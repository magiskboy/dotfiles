# Vendored: ssh-config 5.2.1

- Source: https://github.com/cyjake/ssh-config
- npm: `ssh-config@5.2.1`
- License: MIT (see `LICENSE`)

## GJS patch

Upstream ESM imports `node:child_process` and `node:os`. Those are replaced with
`./nodeShims.js` (GLib-backed `spawnSync` + `os.userInfo` + env).

`glob.js` is unmodified pure JS.

## Upgrade

1. Download the new package tarball from npm.
2. Copy `lib/glob.js` and `lib/ssh-config.js`.
3. Re-apply the import / `process.env` replacements.
4. Update the version in this file.
