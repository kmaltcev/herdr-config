# Herdr config

My [Herdr](https://herdr.dev) setup (`~/.config/herdr-app`): the Orca layout with edits, plus mods.

- Layout: `layouts/orca.json` (based on VladTemp27/herdr-orca), with a fixed-size bottom sidebar and no Automations link.
- Files panel (`mods/files-open-with`): editable files, save/format, syntax highlighting for more languages and dotfiles, drag to terminal, move to Trash, open on double-click.
- GitHub tab (`mods/issues`): PRs, Actions (workflows, runs, Run workflow with branches and inputs), Issues, Projects.
- `mods/sidebar-nav`: GitHub opens as a tab; Mod settings as a popup.
- `keys.json`: personal key bindings.

Third-party mods keep their original licenses (see `LICENSE-omarchy` and `munza-herdr-mods-*`).

To use: clone into `~/.config/herdr-app` (back up the existing folder first).

To share the Orca layout with co-workers, use [`share/orca`](share/orca): ask a Herdr agent to
"add this layout: https://github.com/kmaltcev/herdr-config/tree/main/share/orca". Run
`share/orca/sync.sh` before committing layout or mod changes, to keep it current.
