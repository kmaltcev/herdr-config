#!/bin/sh
# Copies the Orca layout, its mods and its keys from your Herdr home into this folder,
# so co-workers install what you run. Run it before committing changes to the layout or its mods.
set -e
cd "$(dirname "$0")"
HOME_DIR="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"

MODS="aws-sso better-changes better-config better-sidebar chrome-tab-groups desktop-notifications excalidraw
file-icons files-open-with hibernate issues jira kubernetes live-ports my-menu my-new-menu my-pane
my-status my-tabs my-worktree new-project new-worktree open-ide open-vscode orca-chrome orca-picker
project-settings resources sidebar-nav t3-actions usage-limits"

rm -rf mods layouts
mkdir -p mods layouts
for name in $MODS; do
  rsync -a --exclude gpui-kit.d.ts --exclude herdr.d.ts --exclude jsconfig.json \
    --exclude node_modules --exclude .cache --exclude .DS_Store \
    "$HOME_DIR/mods/$name/" "mods/$name/"
done

python3 - "$HOME_DIR" <<'EOF'
import json, sys
home = sys.argv[1]
layout = json.load(open(f"{home}/layouts/orca.json"))
layout.pop("cloned_from", None)
json.dump(layout, open("layouts/orca.json", "w"), indent=2, ensure_ascii=False)

# Only the keys this layout brings: its own section, and global/terminal keys that open its mods.
# Herdr's default shortcuts stay out, so merging asks nothing for them.
mods = set(open("sync.sh").read().split('MODS="')[1].split('"')[0].split())
keys = json.load(open(f"{home}/keys.json"))
def ours(action):
    target = action.split(":", 1)[1] if action.startswith("mod.open:") else action.split(".", 1)[0]
    return target in mods
out = {}
for section in ("global", "terminal"):
    picked = {k: v for k, v in keys.get(section, {}).items() if ours(v)}
    if picked: out[section] = picked
out["layout:orca"] = keys.get("layout:orca", {})
json.dump(out, open("keys.json", "w"), indent=2, ensure_ascii=False)
EOF

echo "Synced $(ls mods | wc -l | tr -d ' ') mods, layouts/orca.json and keys.json"
