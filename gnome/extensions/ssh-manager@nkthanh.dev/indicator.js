import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';

export const SshIndicator = GObject.registerClass(
class SshIndicator extends PanelMenu.Button {
    _init(extension, sessionManager, configStore) {
        super._init(0.5, 'SSH Manager');

        this._extension = extension;
        this._sessions = sessionManager;
        this._configStore = configStore;
        this._settings = extension.getSettings();
        this._filter = '';

        const label = new St.Label({
            text: 'SSH',
            y_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this.add_child(label);

        this.menu.addMenuItem(this._buildSearchItem());
        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        this._hostsSection = new PopupMenu.PopupMenuSection();
        this.menu.addMenuItem(this._hostsSection);
        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this.menu.addMenuItem(this._buildFooter());

        this.menu.connect('open-state-changed', (_menu, isOpen) => {
            if (isOpen) {
                this._rebuildHosts(true);
            } else if (this._searchEntry) {
                this._searchEntry.set_text('');
                this._filter = '';
            }
        });

        this._rebuildHosts(true);
    }

    onConfigChanged() {
        if (this.menu.isOpen)
            this._rebuildHosts(false);
    }

    _buildSearchItem() {
        const item = new PopupMenu.PopupBaseMenuItem({
            reactive: false,
            can_focus: false,
            style_class: 'ssh-manager-search-item',
        });

        this._searchEntry = new St.Entry({
            style_class: 'ssh-manager-search-entry',
            hint_text: 'Search…',
            can_focus: true,
            x_expand: true,
        });

        const text = this._searchEntry.clutter_text;
        text.connect('text-changed', () => {
            this._filter = this._searchEntry.get_text().trim();
            this._rebuildHosts(false);
        });
        text.connect('activate', () => {
            const hosts = this._filteredHosts();
            if (hosts.length === 0)
                return;
            this._sessions.launch(hosts[0], this._settings);
            this._rebuildHosts(true);
        });

        item.add_child(this._searchEntry);
        return item;
    }

    _rebuildHosts(rescanSessions) {
        this._hostsSection.removeAll();
        if (rescanSessions)
            this._sessions.rescan();

        this._pruneFavorites();

        const hosts = this._filteredHosts();
        if (hosts.length === 0) {
            const empty = new PopupMenu.PopupMenuItem(
                this._filter ? 'No matching hosts' : 'No hosts in ~/.ssh/config',
                {reactive: false},
            );
            this._hostsSection.addMenuItem(empty);
            return;
        }

        for (const host of hosts)
            this._hostsSection.addMenuItem(this._buildHostItem(host));
    }

    _orderedHosts() {
        const all = this._configStore.getHosts();
        const present = new Set(all);
        const favorites = this._settings.get_strv('favorites').filter(h => present.has(h));
        const favSet = new Set(favorites);
        const rest = all.filter(h => !favSet.has(h));
        return [...favorites, ...rest];
    }

    _filteredHosts() {
        const q = this._filter.toLowerCase();
        return this._orderedHosts().filter(host => {
            if (!q)
                return true;
            const details = this._configStore.getDetails(host);
            return host.toLowerCase().includes(q) ||
                (details.subtitle && details.subtitle.toLowerCase().includes(q));
        });
    }

    _pruneFavorites() {
        const present = new Set(this._configStore.getHosts());
        const favorites = this._settings.get_strv('favorites');
        const pruned = favorites.filter(h => present.has(h));
        if (pruned.length !== favorites.length)
            this._settings.set_strv('favorites', pruned);
    }

    _isFavorite(host) {
        return this._settings.get_strv('favorites').includes(host);
    }

    _toggleFavorite(host) {
        let favorites = this._settings.get_strv('favorites');
        if (favorites.includes(host))
            favorites = favorites.filter(h => h !== host);
        else
            favorites = [...favorites, host];
        this._settings.set_strv('favorites', favorites);
        this._rebuildHosts(false);
    }

    _buildHostItem(host) {
        const sessions = this._sessions.getSessions(host);
        const details = this._configStore.getDetails(host);
        const item = new PopupMenu.PopupSubMenuMenuItem('');
        item.add_style_class_name('ssh-manager-host-item');

        // Keep _triangle for open/close animation; hide via CSS.
        item.label.hide();

        const textBox = new St.BoxLayout({
            vertical: true,
            x_expand: true,
            y_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });
        textBox.add_child(new St.Label({
            text: host,
            x_expand: true,
        }));
        if (details.subtitle) {
            textBox.add_child(new St.Label({
                text: details.subtitle,
                style_class: 'ssh-manager-host-subtitle',
                x_expand: true,
            }));
        }
        item.insert_child_at_index(textBox, 1);

        let insertAt = 2;
        if (details.hasJump) {
            const jump = new St.Icon({
                icon_name: 'network-workgroup-symbolic',
                style_class: 'popup-menu-icon ssh-manager-jump-icon',
                icon_size: 14,
                accessible_name: 'Jump host',
            });
            item.insert_child_at_index(jump, insertAt++);
        }

        if (sessions.length > 0) {
            const icon = new St.Icon({
                icon_name: 'network-transmit-receive-symbolic',
                style_class: 'popup-menu-icon ssh-manager-connected-icon',
                icon_size: 14,
            });
            item.insert_child_at_index(icon, insertAt++);

            const count = new St.Label({
                text: String(sessions.length),
                style_class: 'ssh-manager-session-count',
                y_align: Clutter.ActorAlign.CENTER,
            });
            item.insert_child_at_index(count, insertAt++);
        }

        const starred = this._isFavorite(host);
        const starBtn = new St.Button({
            style_class: `ssh-manager-row-button${starred ? ' ssh-manager-starred' : ''}`,
            child: new St.Icon({
                icon_name: starred ? 'starred-symbolic' : 'non-starred-symbolic',
                icon_size: 14,
            }),
            x_align: Clutter.ActorAlign.END,
            can_focus: true,
            reactive: true,
            track_hover: true,
        });
        starBtn.connect('clicked', () => {
            this._toggleFavorite(host);
            return Clutter.EVENT_STOP;
        });
        item.add_child(starBtn);

        const addBtn = new St.Button({
            style_class: 'ssh-manager-row-button',
            child: new St.Icon({
                icon_name: 'list-add-symbolic',
                icon_size: 14,
            }),
            x_align: Clutter.ActorAlign.END,
            can_focus: true,
            reactive: true,
            track_hover: true,
        });
        addBtn.connect('clicked', () => {
            this._sessions.launch(host, this._settings);
            this._rebuildHosts(true);
            return Clutter.EVENT_STOP;
        });
        item.add_child(addBtn);

        if (sessions.length === 0) {
            const none = new PopupMenu.PopupMenuItem('No active sessions', {
                reactive: false,
            });
            item.menu.addMenuItem(none);
        } else {
            for (const session of sessions)
                item.menu.addMenuItem(this._buildSessionItem(session));
        }

        return item;
    }

    _buildSessionItem(session) {
        const item = new PopupMenu.PopupBaseMenuItem();
        const duration = this._sessions.formatDuration(session);
        const label = new St.Label({
            text: `Session ${session.id}  ·  ${duration}`,
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });
        item.add_child(label);

        item.connect('activate', () => {
            this._sessions.focus(session);
        });

        const delBtn = new St.Button({
            style_class: 'ssh-manager-row-button',
            child: new St.Icon({
                icon_name: 'edit-delete-symbolic',
                icon_size: 14,
            }),
            can_focus: true,
            reactive: true,
            track_hover: true,
        });
        delBtn.connect('clicked', () => {
            this.menu.close();
            this._confirmTerminate(session);
            return Clutter.EVENT_STOP;
        });
        item.add_child(delBtn);

        return item;
    }

    _confirmTerminate(session) {
        const dialog = new ModalDialog.ModalDialog();

        const message = new St.Label({
            text: `Stop and close session ${session.id} (${session.host})?`,
        });
        dialog.contentLayout.add_child(message);

        dialog.setButtons([
            {
                label: 'Cancel',
                key: Clutter.KEY_Escape,
                action: () => dialog.close(),
            },
            {
                label: 'Stop',
                default: true,
                action: () => {
                    this._sessions.terminate(session);
                    dialog.close();
                },
            },
        ]);

        dialog.open();
    }

    _buildFooter() {
        const item = new PopupMenu.PopupBaseMenuItem({
            reactive: false,
            can_focus: false,
            style_class: 'ssh-manager-footer-item',
        });

        const box = new St.BoxLayout({
            style_class: 'ssh-manager-footer',
            clip_to_allocation: true,
            x_expand: true,
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
            reactive: true,
        });

        const reload = this._roundButton('view-refresh-symbolic');
        reload.connect('clicked', () => {
            this._configStore.reload();
            this._rebuildHosts(true);
        });

        const settings = this._roundButton('preferences-system-symbolic');
        settings.connect('clicked', () => {
            this.menu.close();
            this._extension.openPreferences();
        });

        box.add_child(reload);
        box.add_child(settings);
        item.add_child(box);
        return item;
    }

    _roundButton(iconName) {
        const button = new St.Button({
            style_class: 'message-list-clear-button button ssh-manager-footer-button',
        });
        button.child = new St.Icon({icon_name: iconName});
        return button;
    }
});
