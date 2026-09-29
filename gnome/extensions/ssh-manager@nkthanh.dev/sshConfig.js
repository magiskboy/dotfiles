import GLib from 'gi://GLib';
import Gio from 'gi://Gio';

import SSHConfig from './vendor/ssh-config/ssh-config.js';

const DEFAULT_CONFIG = GLib.build_filenamev([GLib.get_home_dir(), '.ssh', 'config']);
const SSH_DIR = GLib.build_filenamev([GLib.get_home_dir(), '.ssh']);

/**
 * Load ~/.ssh/config with Include expansion (Host / Match via ssh-config).
 * @returns {{hosts: string[], config: object|null, watchedPaths: string[]}}
 */
export function loadSshConfig(configPath = DEFAULT_CONFIG) {
    try {
        const visited = new Set();
        const config = loadAndExpand(configPath, visited, SSH_DIR);
        return {
            hosts: listHosts(config),
            config,
            watchedPaths: [...visited],
        };
    } catch (e) {
        console.error(`SSH Manager: failed to load ssh config: ${e}`);
        return {hosts: [], config: null, watchedPaths: [configPath]};
    }
}

export function listHosts(config) {
    if (!config)
        return [];

    const hosts = [];
    const seen = new Set();

    for (const line of config) {
        if (line.type !== SSHConfig.DIRECTIVE)
            continue;
        if (!/^host$/i.test(line.param))
            continue;

        const values = Array.isArray(line.value)
            ? line.value.map(v => v.val)
            : String(line.value).split(/\s+/);

        for (const alias of values) {
            if (!alias || alias.includes('*') || alias.includes('?'))
                continue;
            if (seen.has(alias))
                continue;
            seen.add(alias);
            hosts.push(alias);
        }
    }

    return hosts;
}

export function getComputed(config, host) {
    if (!config)
        return null;
    try {
        return config.compute(host, {ignoreCase: true});
    } catch (e) {
        console.debug(`SSH Manager: compute(${host}) failed: ${e}`);
        return null;
    }
}

/**
 * @returns {{alias: string, user: string|null, hostname: string, subtitle: string|null, hasJump: boolean}}
 */
export function getHostDetails(config, alias) {
    const computed = getComputed(config, alias) || {};
    const user = computed.user || null;
    const hostname = computed.hostname || alias;

    let subtitle = null;
    if (user)
        subtitle = `${user}@${hostname}`;
    else if (hostname !== alias)
        subtitle = hostname;

    const hasJump = !!(computed.proxyjump || computed.proxycommand);

    return {alias, user, hostname, subtitle, hasJump};
}

/** Cached SSH config with file monitors for Includes. */
export class ConfigStore {
    constructor(configPath = DEFAULT_CONFIG) {
        this._path = configPath;
        this._hosts = [];
        this._config = null;
        this._details = new Map();
        this._watchedPaths = [];
        this._monitors = [];
        this._monitorIds = [];
        this._onChange = null;
        this._debounceId = 0;
        this.reload();
    }

    getHosts() {
        return this._hosts;
    }

    getDetails(alias) {
        if (this._details.has(alias))
            return this._details.get(alias);
        return getHostDetails(this._config, alias);
    }

    reload() {
        const {hosts, config, watchedPaths} = loadSshConfig(this._path);
        this._hosts = hosts;
        this._config = config;
        this._watchedPaths = watchedPaths.length ? watchedPaths : [this._path];
        this._details.clear();
        for (const host of hosts)
            this._details.set(host, getHostDetails(config, host));

        // Refresh monitors only when already watching (paths may change via Include).
        if (this._onChange !== null)
            this._refreshMonitors();
    }


    startWatching(onChange) {
        this._onChange = onChange;
        this._refreshMonitors();
    }

    stopWatching() {
        this._onChange = null;
        this._clearDebounce();
        this._clearMonitors();
    }

    _refreshMonitors() {
        this._clearMonitors();
        for (const path of this._watchedPaths) {
            try {
                const file = Gio.File.new_for_path(path);
                const monitor = file.monitor_file(Gio.FileMonitorFlags.NONE, null);
                const id = monitor.connect('changed', () => this._scheduleReload());
                this._monitors.push(monitor);
                this._monitorIds.push(id);
            } catch (e) {
                console.debug(`SSH Manager: monitor failed for ${path}: ${e}`);
            }
        }
    }

    _scheduleReload() {
        this._clearDebounce();
        this._debounceId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 300, () => {
            this._debounceId = 0;
            this.reload();
            try {
                this._onChange?.();
            } catch (e) {
                console.error(`SSH Manager: config change handler failed: ${e}`);
            }
            return GLib.SOURCE_REMOVE;
        });
    }

    _clearDebounce() {
        if (this._debounceId) {
            GLib.source_remove(this._debounceId);
            this._debounceId = 0;
        }
    }

    _clearMonitors() {
        for (let i = 0; i < this._monitors.length; i++) {
            try {
                this._monitors[i].disconnect(this._monitorIds[i]);
                this._monitors[i].cancel();
            } catch {
                // ignore
            }
        }
        this._monitors = [];
        this._monitorIds = [];
    }
}

function loadAndExpand(path, visited, baseDir) {
    const resolved = resolvePath(path, baseDir);
    if (visited.has(resolved))
        return new SSHConfig();
    visited.add(resolved);

    const text = readFile(resolved);
    if (text === null)
        return new SSHConfig();

    const config = SSHConfig.parse(text);
    expandIncludes(config, visited, GLib.path_get_dirname(resolved));
    return config;
}

function expandIncludes(config, visited, baseDir) {
    for (let i = 0; i < config.length; i++) {
        const line = config[i];

        if (line.type === SSHConfig.DIRECTIVE && 'config' in line && line.config)
            expandIncludes(line.config, visited, baseDir);

        if (line.type !== SSHConfig.DIRECTIVE)
            continue;
        if (!/^include$/i.test(line.param))
            continue;

        const patterns = Array.isArray(line.value)
            ? line.value.map(v => v.val)
            : [String(line.value)];

        const included = new SSHConfig();
        for (const pattern of patterns) {
            for (const filePath of expandIncludePattern(pattern, baseDir)) {
                const part = loadAndExpand(filePath, visited, SSH_DIR);
                included.push(...part);
            }
        }

        config.splice(i, 1, ...included);
        i += included.length - 1;
    }
}

function expandIncludePattern(pattern, baseDir) {
    let path = pattern.trim();
    if (!path)
        return [];

    if (path.startsWith('~/'))
        path = GLib.build_filenamev([GLib.get_home_dir(), path.slice(2)]);
    else if (!GLib.path_is_absolute(path))
        path = GLib.build_filenamev([baseDir || SSH_DIR, path]);

    if (!path.includes('*') && !path.includes('?'))
        return [path];

    const dir = GLib.path_get_dirname(path);
    const namePattern = GLib.path_get_basename(path);
    const directory = Gio.File.new_for_path(dir);

    let children;
    try {
        children = directory.enumerate_children(
            'standard::name,standard::type',
            Gio.FileQueryInfoFlags.NONE,
            null,
        );
    } catch {
        return [];
    }

    const matches = [];
    while (true) {
        const info = children.next_file(null);
        if (!info)
            break;
        if (info.get_file_type() !== Gio.FileType.REGULAR)
            continue;
        const name = info.get_name();
        if (GLib.pattern_match_simple(namePattern, name))
            matches.push(GLib.build_filenamev([dir, name]));
    }
    children.close(null);
    matches.sort();
    return matches;
}

function resolvePath(path, baseDir) {
    let p = path;
    if (p.startsWith('~/'))
        p = GLib.build_filenamev([GLib.get_home_dir(), p.slice(2)]);
    else if (!GLib.path_is_absolute(p))
        p = GLib.build_filenamev([baseDir || SSH_DIR, p]);
    return p;
}

function readFile(path) {
    try {
        const file = Gio.File.new_for_path(path);
        const [, contents] = file.load_contents(null);
        return new TextDecoder().decode(contents);
    } catch {
        return null;
    }
}
