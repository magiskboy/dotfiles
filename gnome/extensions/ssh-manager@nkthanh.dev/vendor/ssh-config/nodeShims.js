/**
 * Minimal Node shims so vendored ssh-config can run under GJS.
 */
import GLib from 'gi://GLib';

export const env = {
    get USER() {
        return GLib.getenv('USER') ?? '';
    },
    get USERNAME() {
        return GLib.getenv('USERNAME') ?? GLib.getenv('USER') ?? '';
    },
};

const os = {
    userInfo() {
        return {username: GLib.get_user_name()};
    },
};

export default os;

/**
 * Compatible with the two spawnSync call shapes used by ssh-config:
 * - spawnSync(shellScript, { shell: true })
 * - spawnSync('nslookup', [host])
 */
export function spawnSync(command, argsOrOptions, _options) {
    try {
        if (argsOrOptions && argsOrOptions.shell) {
            const [, , , status] = GLib.spawn_command_line_sync(command);
            return {status, stderr: ''};
        }

        const argv = Array.isArray(argsOrOptions)
            ? [command, ...argsOrOptions]
            : [command];
        const [ok, stdout, stderr, status] = GLib.spawn_sync(
            null,
            argv,
            null,
            GLib.SpawnFlags.SEARCH_PATH,
            null,
        );

        return {
            status: ok === false ? 1 : status,
            stdout: stdout ? new TextDecoder().decode(stdout) : '',
            stderr: stderr ? new TextDecoder().decode(stderr) : '',
        };
    } catch (e) {
        console.debug(`ssh-config spawnSync failed: ${e}`);
        return {status: 1, stdout: '', stderr: String(e)};
    }
}
