import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {ConfigStore} from './sshConfig.js';
import {SshIndicator} from './indicator.js';
import {SessionManager} from './sessions.js';

export default class SshManagerExtension extends Extension {
    enable() {
        this._configStore = new ConfigStore();
        this._sessions = new SessionManager();
        this._sessions.startWatching();

        this._indicator = new SshIndicator(this, this._sessions, this._configStore);

        this._configStore.startWatching(() => {
            this._indicator?.onConfigChanged();
        });

        let pos = Main.sessionMode.panel.left.length;
        if ('places-menu' in Main.panel.statusArea)
            pos++;
        Main.panel.addToStatusArea(this.uuid, this._indicator, pos, 'left');
    }

    disable() {
        this._configStore?.stopWatching();
        this._configStore = null;

        this._indicator?.destroy();
        this._indicator = null;

        this._sessions?.stopWatching();
        this._sessions = null;
    }
}
