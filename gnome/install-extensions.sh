#!/usr/bin/env bash
set -euo pipefail

sudo dnf install -y \
  gnome-extensions-app \
  gnome-shell-extension-dash-to-dock \
  gnome-shell-extension-apps-menu \
  gnome-shell-extension-caffeine \
  gnome-shell-extension-places-menu \
  gnome-shell-extension-appindicator
