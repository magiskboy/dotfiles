import GLib from 'gi://GLib';
import Gio from 'gi://Gio';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export const TITLE_PREFIX = 'ssh-manager:';

export class SessionManager {
    constructor() {
        this._sessions = new Map();
        this._windowCreatedId = 0;
        this._windowSignals = new Map();
    }

    startWatching() {
        this._windowCreatedId = global.display.connect(
            'window-created',
            (_display, window) => this._onWindowCreated(window),
        );
        this.rescan();
    }

    stopWatching() {
        if (this._windowCreatedId) {
            global.display.disconnect(this._windowCreatedId);
            this._windowCreatedId = 0;
        }

        for (const [window, signalId] of this._windowSignals) {
            try {
                window.disconnect(signalId);
            } catch {
                // ignore
            }
        }
        this._windowSignals.clear();
        this._sessions.clear();
    }

    getSessions(host) {
        return [...this._sessions.values()].filter(s => s.host === host);
    }

    getAll() {
        return [...this._sessions.values()];
    }

    launch(host, settings) {
        const id = this._makeId();
        const title = `${TITLE_PREFIX}${host}:${id}`;
        const overrides = settings.get_value('host-commands').deep_unpack();
        const template = (overrides && overrides[host]) ||
            settings.get_string('terminal-command');
        const command = template
            .replaceAll('%title', title)
            .replaceAll('%host', host);


        try {
            const argv = ['bash', '-lc', command];
            const proc = Gio.Subprocess.new(argv, Gio.SubprocessFlags.NONE);
            this._sessions.set(id, {
                id,
                host,
                title,
                window: null,
                startedAt: GLib.get_monotonic_time(),
                proc,
            });
            return id;
        } catch (e) {
            console.error(`SSH Manager: failed to launch session: ${e}`);
            Main.notifyError('SSH Manager', `Failed to launch terminal:\n${e.message || e}`);
            return null;
        }
    }

    focus(session) {
        if (session?.window)
            Main.activateWindow(session.window);
    }

    terminate(session) {
        if (!session)
            return;

        if (session.window) {
            session.window.delete(global.get_current_time());
            return;
        }

        this._sessions.delete(session.id);
    }

    rescan() {
        const actors = global.get_window_actors();
        for (const actor of actors) {
            const window = actor.meta_window;
            if (window)
                this._tryAttachWindow(window);
        }
    }

    formatDuration(session) {
        const elapsedUs = GLib.get_monotonic_time() - session.startedAt;
        const seconds = Math.max(0, Math.floor(elapsedUs / 1_000_000));
        if (seconds < 60)
            return `${seconds}s`;
        const minutes = Math.floor(seconds / 60);
        if (minutes < 60) {
            const rem = seconds % 60;
            return rem ? `${minutes}m ${rem}s` : `${minutes}m`;
        }
        const hours = Math.floor(minutes / 60);
        const remMin = minutes % 60;
        return remMin ? `${hours}h ${remMin}m` : `${hours}h`;
    }

    _onWindowCreated(window) {
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 200, () => {
            this._tryAttachWindow(window);
            return GLib.SOURCE_REMOVE;
        });
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1000, () => {
            this._tryAttachWindow(window);
            return GLib.SOURCE_REMOVE;
        });
    }

    _tryAttachWindow(window) {
        let title;
        try {
            title = window.get_title();
        } catch {
            return;
        }
        if (!title || !title.startsWith(TITLE_PREFIX))
            return;

        const rest = title.slice(TITLE_PREFIX.length);
        const sep = rest.lastIndexOf(':');
        if (sep <= 0)
            return;

        const host = rest.slice(0, sep);
        const id = rest.slice(sep + 1);
        if (!host || !id)
            return;

        let session = this._sessions.get(id);
        if (!session) {
            session = {
                id,
                host,
                title,
                window: null,
                startedAt: GLib.get_monotonic_time(),
                proc: null,
            };
            this._sessions.set(id, session);
        }

        if (session.window === window)
            return;

        session.window = window;
        session.host = host;
        session.title = title;

        if (!this._windowSignals.has(window)) {
            const signalId = window.connect('unmanaged', win => {
                this._detachWindow(win);
            });
            this._windowSignals.set(window, signalId);
        }
    }

    _detachWindow(window) {
        const signalId = this._windowSignals.get(window);
        if (signalId) {
            try {
                window.disconnect(signalId);
            } catch {
                // already gone
            }
            this._windowSignals.delete(window);
        }

        for (const [id, session] of this._sessions) {
            if (session.window === window)
                this._sessions.delete(id);
        }
    }

    _makeId() {
        return Math.random().toString(36).slice(2, 8);
    }
}
