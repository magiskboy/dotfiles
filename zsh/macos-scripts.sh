#!/bin/zsh

function set_system_color() {
    color="$1"

    case ${color:-} in
        light)
            osascript -e "
            tell application \"System Events\"
                tell appearance preferences
                    set dark mode to false
                end tell
            end tell
            "
            ;;
        dark)
            osascript -e "
            tell application \"System Events\"
                tell appearance preferences
                    set dark mode to true
                end tell
            end tell
            "
            ;;
        *)
            echo "Usage: $0 {light|dark}"
            exit 1
            ;;
    esac
}


function set_alacritty_color() {
    color=$1

    if [[ $color -eq "light" || $color -eq "dark" ]]; then
        cat > ~/.dotfiles/alacritty/current-theme.toml <<EOF
[general]
import = ["~/.dotfiles/alacritty/themes/$color.toml"]
EOF

    else
        echo "Usage: $0 {light|dark}"
        exit 1
    fi
}

