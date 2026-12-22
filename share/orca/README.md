# Orca (kmaltcev) for Herdr

Our team's [Herdr](https://herdr.dev) layout: VladTemp27's [Orca](https://github.com/VladTemp27/herdr-orca)
with Chrome-style space groups, an Obsidian-style icon rail, GitHub / Jira / Kubernetes tabs, and Copilot usage
in the status bar. See [RECIPE.md](RECIPE.md) for what it does and how it's built.

![Orca](preview.png)

## Install

You need read access to `kmaltcev/herdr-config` (ask the repo owner) and `gh` logged in with it.
Then ask your Herdr agent:

> Read ~/.config/herdr-app/AGENTS.md, then add this layout: https://github.com/kmaltcev/herdr-config/tree/main/share/orca

The agent copies `layouts/orca.json` and the 29 folders in `mods/`, renaming anything whose name you
already use. It merges `keys.json`, asking before it replaces a key you use. Your own layout stays;
`ctrl-shift-l` switches between them.

By hand:

1. `gh repo clone kmaltcev/herdr-config /tmp/herdr-config`
2. Copy `share/orca/layouts/orca.json` to `~/.config/herdr-app/layouts/` and each folder in
   `share/orca/mods/` to `~/.config/herdr-app/mods/`. Don't overwrite a folder you already have:
   rename it and the `mod` names that point at it.
3. Merge `share/orca/keys.json` into `~/.config/herdr-app/keys.json` (its `layout:orca` section
   applies only while this layout shows).
4. Run `herdr-app check ~/.config/herdr-app/mods/<name>` for each mod, then
   `herdr-app do layout.switch '{"name":"orca"}'`.

What it uses:
- `git`, and `gh` logged in (GitHub tab, Copilot usage).
- `twg` logged in (`twg auth login`) for the Jira tab.
- `kubectl` and `k9s` for Kubernetes.
- `claude` / `codex` CLIs for their usage limits. Hide either behind ⚙ in the usage panel if you
  don't use it.
- `terminal-notifier` if installed.

Built on macOS with Herdr 0.1.21.

### What reaches outside Herdr

Some mods run programs or use the network, so check before you add them:
- `issues` and `usage-limits` call `gh`. `jira` calls `twg`. `kubernetes` runs `kubectl` and `k9s`.
- `hibernate` runs `ps` and stops programs; `resources` runs `ps`; `live-ports` runs `lsof`.
- `better-changes` and `new-worktree` run `git`. `open-ide` and `open-vscode` open apps.
- `better-config` keeps a copy of changed settings in `~/.config/herdr-mods/better-config/`.

## Updating

After changing the layout or one of its mods in your own Herdr, run `share/orca/sync.sh` and commit.
It copies them from `~/.config/herdr-app` into this folder, leaving out Herdr's type files. It also
trims `keys.json` to this layout's section and the keys that open its mods.

## License

Apache-2.0 (see `LICENSE` and `NOTICE`). Third-party parts keep their licences: munza's mods
(Apache-2.0) and masahosono's Chrome Tab Groups (MIT) in `licenses/`; Excalidraw and the Material Icon
Theme (MIT) in their mod folders.
