import Adw from 'gi://Adw';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences} from
    'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

const PRESETS = [
    {
        id: 'ptyxis',
        title: 'Ptyxis',
        command: 'ptyxis -s -T %title -- bash -c "ssh %host; exec bash"',
    },
    {
        id: 'gnome-terminal',
        title: 'GNOME Terminal',
        command: 'gnome-terminal --title %title -- bash -c "ssh %host; exec bash"',
    },
    {
        id: 'kgx',
        title: 'GNOME Console',
        command: 'kgx -t %title -- bash -c "ssh %host; exec bash"',
    },
    {
        id: 'custom',
        title: 'Custom',
        command: null,
    },
];

export default class SshManagerPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        window._settings = settings;

        const page = new Adw.PreferencesPage();
        window.add(page);

        page.add(this._buildTerminalGroup(settings));
        page.add(this._buildHostCommandsGroup(settings, window));
    }

    _buildTerminalGroup(settings) {
        const group = new Adw.PreferencesGroup({
            title: 'Terminal',
        });

        const model = new Gtk.StringList();
        for (const preset of PRESETS)
            model.append(preset.title);

        const combo = new Adw.ComboRow({
            title: 'Preset',
            model,
        });

        const commandRow = new Adw.EntryRow({
            title: 'Command',
        });
        commandRow.set_text(settings.get_string('terminal-command'));

        const applyPresetUi = () => {
            const presetId = settings.get_string('terminal-preset');
            const index = Math.max(0, PRESETS.findIndex(p => p.id === presetId));
            combo.selected = index;
            commandRow.visible = PRESETS[index].id === 'custom';
            commandRow.set_text(settings.get_string('terminal-command'));
        };

        combo.connect('notify::selected', () => {
            const preset = PRESETS[combo.selected] ?? PRESETS[0];
            settings.set_string('terminal-preset', preset.id);
            if (preset.command) {
                settings.set_string('terminal-command', preset.command);
                commandRow.set_text(preset.command);
            }
            commandRow.visible = preset.id === 'custom';
        });

        commandRow.connect('changed', () => {
            if (settings.get_string('terminal-preset') !== 'custom')
                return;
            settings.set_string('terminal-command', commandRow.get_text());
        });

        group.add(combo);
        group.add(commandRow);
        applyPresetUi();
        return group;
    }

    _buildHostCommandsGroup(settings, window) {
        const group = new Adw.PreferencesGroup({
            title: 'Host commands',
        });

        const hostRow = new Adw.EntryRow({title: 'Host'});
        const commandRow = new Adw.EntryRow({title: 'Command'});
        const addRow = new Adw.ActionRow({title: 'Add override'});
        const addBtn = new Gtk.Button({
            label: 'Add',
            valign: Gtk.Align.CENTER,
            css_classes: ['suggested-action'],
        });
        addRow.add_suffix(addBtn);
        addRow.set_activatable_widget(addBtn);

        let listedRows = [];

        const refresh = () => {
            for (const row of listedRows)
                group.remove(row);
            listedRows = [];

            const map = settings.get_value('host-commands').deep_unpack();
            for (const host of Object.keys(map).sort()) {
                const row = new Adw.ActionRow({
                    title: host,
                    subtitle: map[host],
                });
                const remove = new Gtk.Button({
                    icon_name: 'user-trash-symbolic',
                    valign: Gtk.Align.CENTER,
                    css_classes: ['flat'],
                });
                remove.connect('clicked', () => {
                    const next = settings.get_value('host-commands').deep_unpack();
                    delete next[host];
                    settings.set_value('host-commands', new GLib.Variant('a{ss}', next));
                });
                row.add_suffix(remove);
                group.add(row);
                listedRows.push(row);
            }

            group.add(hostRow);
            group.add(commandRow);
            group.add(addRow);
            listedRows.push(hostRow, commandRow, addRow);
        };

        addBtn.connect('clicked', () => {
            const host = hostRow.get_text().trim();
            const command = commandRow.get_text().trim();
            if (!host || !command)
                return;
            const next = settings.get_value('host-commands').deep_unpack();
            next[host] = command;
            settings.set_value('host-commands', new GLib.Variant('a{ss}', next));
            hostRow.set_text('');
            commandRow.set_text('');
        });

        const changedId = settings.connect('changed::host-commands', refresh);
        window.connect('destroy', () => settings.disconnect(changedId));
        refresh();
        return group;
    }
}
