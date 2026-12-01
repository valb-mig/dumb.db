#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
dest="$HOME/.local/opt/dumb-db"
units="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
bin="$root/src-tauri/target/release/dumb_db"

cd "$root"
CARGO_BUILD_JOBS=4 pnpm tauri build --no-bundle

mkdir -p "$dest" "$units"
if [ -f "$dest/dumb-db" ]; then
  cp -p "$dest/dumb-db" "$dest/dumb-db.prev"
fi
install -m 755 "$bin" "$dest/dumb-db.new"
mv -f "$dest/dumb-db.new" "$dest/dumb-db"
install -m 644 "$root/src-tauri/icons/icon.png" "$dest/icon.png"
install -m 644 "$root/deploy/dumb-db.service" "$units/dumb-db.service"

was="$(systemctl --user is-active dumb-db || true)"
systemctl --user daemon-reload
systemctl --user enable --now dumb-db
if [ "$was" = active ]; then
  systemctl --user restart dumb-db
fi

systemctl --user --no-pager --lines=3 status dumb-db || true
echo "instalado em $dest/dumb-db; logs: journalctl --user -u dumb-db -f"
