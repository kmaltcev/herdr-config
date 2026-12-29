# Herdr config

My [Herdr](https://herdr.dev) setup (`~/.config/herdr-app`): the Orca layout with edits, plus mods.

- Layout: `layouts/orca.json` (based on VladTemp27/herdr-orca), with a fixed-size bottom sidebar and no Automations link.
- Layout: `layouts/mission.json` (built on Orca; cmd-alt-l switches): spaces and agents with status, context %, ticket and PR,
  plus Mission (cmd-shift-m), Jira (cmd-shift-j), Kubernetes (cmd-shift-k: pick a cluster, k9s opens), git graph (cmd-shift-g) and review (cmd-shift-r).
  All its views are `mods/mission`; clusters, namespace and Jira site are at the top of `mods/mission/store.js`.
  It reads Copilot's session files, `gh`, `twg` and `kubectl` (read only). Inspired by the look of enchang1017/herdr-mod.
  Jira has Assigned to me, Created by me, My sprint, Watching and Updated recently, by status, with search and JQL.
  Tabs move between spaces of one machine: drag them in the sidebar (or from the top bar onto it), or right-click, Move to.
  Herdr has no command for that, so `mods/mission/move.py` edits the core's versioned layout document.
  `mods/mission/groups.js` is chrome-tab-groups (MIT); `mods/git-graph` (rabeeh-ta, MIT, update check off) and
  `mods/reviewer` (vytasgavelis, MIT, starts Copilot only) are changed copies.
- `mods/spotify-mini` (stefanoginella/herdr-powertools, MIT): Spotify in the status row, ctrl-cmd-m opens it. macOS only. Changed here: no heart (Spotify doesn't tell whether a song is liked), the album or cover (or `a`) opens the album in Spotify (looked up on open.spotify.com on click), and + Pin picks from your own library, read by `playlists.py` from the Spotify app's local cache (undocumented format; pasting a link still works).
- Files panel (`mods/files-open-with`): editable files, save/format, syntax highlighting for more languages and dotfiles, drag to terminal, move to Trash, open on double-click.
- GitHub tab (`mods/issues`): PRs, Actions (workflows, runs, Run workflow with branches and inputs), Issues, Projects.
- `mods/sidebar-nav`: GitHub opens as a tab; Mod settings as a popup.
- `keys.json`: personal key bindings.

Third-party mods keep their original licenses (see `munza-herdr-mods-*`).

To use: clone into `~/.config/herdr-app` (back up the existing folder first).

To share the Orca layout with co-workers, use [`share/orca`](share/orca): ask a Herdr agent to
"add this layout: https://github.com/kmaltcev/herdr-config/tree/main/share/orca". Run
`share/orca/sync.sh` before committing layout or mod changes, to keep it current.
