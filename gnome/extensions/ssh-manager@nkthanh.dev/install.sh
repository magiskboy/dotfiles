#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"
glib-compile-schemas schemas/
gnome-extensions pack \
  --extra-source=sshConfig.js \
  --extra-source=sessions.js \
  --extra-source=indicator.js \
  --extra-source=vendor \
  -f -o /tmp/
gnome-extensions install -f /tmp/ssh-manager@nkthanh.dev.shell-extension.zip
restorecon -RF "${HOME}/.local/share/gnome-shell/extensions/ssh-manager@nkthanh.dev"
gnome-extensions enable ssh-manager@nkthanh.dev || true
echo "Installed. On Wayland, log out/in (or restart GNOME Shell) to load the extension."
