# Orca (kmaltcev)

A Herdr layout based on [VladTemp27's Orca](https://github.com/VladTemp27/herdr-orca), set up for our
team. On the left: a sidebar with GitHub, Jira, Kubernetes and Mod settings links, and spaces in Chrome-style
coloured groups with each space's tabs and agents listed under it. The sidebar folds to an icon rail
like Obsidian's. In the middle: tabs and framed panes. On the right: a hideable Files and Changes panel.
At the bottom: a status bar with Claude, Codex and Copilot usage, a resource meter and live ports.

![Orca](preview.png)

## What you see

No system title bar (`"titlebar": "none"`). On macOS the traffic lights sit at 12,16 over the sidebar.
The window has a 1px `border` outline. There's no divider line between the sidebar and the work area;
the background is `canvas` and the theme is `paper` (light) or `graphite` (dark).

- **Sidebar** (`background: chrome`): 201px by default, 44–480px.
  - `brand` (42px, `orca-chrome`, `window_drag`): the Herdr mark and name, search (opens `orca-picker`),
    and a collapse button. The header has a 1px line under it, level with the tab bar's.
  - `sidebar-nav` (136px): **GitHub** and **Jira** open as tabs in the focused space (reusing an
    open one). **Kubernetes** and **Mod settings** (munza's `better-config`) open as popups.
  - **Spaces** (`chrome-tab-groups`): Herdr's "Search or run" field, then each machine's spaces.
    Spaces can sit in coloured **groups** (a pill with the group's name, and a coloured line down
    its spaces). Each space row has its mark (a colour dot, an emoji icon, or a lettered square,
    following Settings › Look › Space marks), its name, and on the right its repo and branch.
    Under each space is its **tab tree**: each tab's agent or program, with the agent's topic. A
    spinner shows working; a dot shows blocked or done. Linked worktrees nest under their repo's
    space on tree lines, showing only their branch.
  - **Agents** panel (`better-sidebar`, `view: agents`): hidden by default; `cmd-shift-a` shows it.
  - Footer (`better-sidebar`, `view: footer`, 60px): Settings, an agent count, the Agents panel
    toggle, and Add machine.
- **Icon rail**: the header's collapse button shrinks the sidebar to 44px. The rail shows each
  space's mark and group tiles. The traffic lights overflow it, and the tab bar pads past them.
- **Tab bar** (42px, `window_drag`): a sidebar toggle, then `my-tabs` pills (an unnamed tab shows its
  agent's topic, else its pane's title or program, then its terminal id: `Fix login t1`). On the right: **+**, **Files**, **Changes**, **Excalidraw**,
  `t3-actions` (108px, the run / "Add action" button) and the right-panel toggle (36px).
- **Main** (padding 8, gap 8): the active tab's panes as cards with a 1px `border` (`accent` when
  focused) and a 30px `my-pane` header.
- **Right panel** (301px, 280–900px): a stack of **Files** (`files-open-with`) and **Changes**
  (`better-changes`).
- **Status bar** (28px): usage limits for Claude Code, Codex and GitHub Copilot (`usage-limits`,
  left, showing what remains), commands (`my-status`), the resource meter (`resources`, 150px), the
  live-ports count (`live-ports`, 64px) and the machine (`my-status`, 120px).
- Three 0px blocks run `desktop-notifications`, `hibernate` and `aws-sso`.

## How it behaves

- **Sidebar width**:
  - The header's button folds the sidebar to the 44px rail and back to its last width (kept in
    shared `sidebar.width`).
  - The tab bar's toggle hides the whole sidebar, or widens it back when it's a rail.
  - At exactly 44px the edge is locked (`body` gets `resizable: false`). At any other width it
    drags.
  - The top bars move the window, so a 5px strip on each side of the sidebar's edge in them
    resizes the sidebar instead.
  - Tooltips: "Collapse to icons" / "Expand sidebar" on the header button; "Hide sidebar" /
    "Expand sidebar" on the tab-bar toggle.
- **Spaces**:
  - Click selects. Drag reorders spaces, moves them into or out of groups, and moves whole groups.
  - Right-click opens the space menu. From the top:
    - 16 emoji icons and ∅. An icon is stored in shared `space.icons`, apart from the name, so an
      unnamed space still follows its folder.
    - Add to new group, Move to <group>, Remove from group.
    - Rename.
    - New worktree / Open worktree (and Remove worktree on a linked one), for a git repo.
    - Close.
  - A group's menu: its name (renames as you type), colours, Ungroup.
- **Agents** show in each space's tab tree with Herdr's status, topic and spinner. Desktop
  notifications mirror "needs you" and "finished".
- **Files** (`files-open-with`):
  - Edit and save files, with syntax colouring for more languages and dotfiles.
  - Drag a file to a terminal.
  - Move to Trash, and open in your own apps from the right-click menu.
  - **Show .\*** hides or shows dotfiles.
  - A file opens in its own tab.
- **GitHub** (`issues`): PRs, Actions (workflows, runs, and Run workflow with branch and inputs),
  Issues and Projects, as a tab.
- **Jira** (`jira`): your work items through the `twg` CLI. Read-only; clicking one opens Jira in
  the browser.
- **Kubernetes** (`kubernetes`): pick a kubectl context; k9s opens in a tab of the focused space
  (reusing that context's tab).
- **+ menu** (`my-new-menu`): new tabs and agents, plus Open in IntelliJ IDEA / PyCharm (`open-ide`)
  and VS Code (`open-vscode`).
- **AWS SSO** (`aws-sso`): Sunday to Thursday from 10:00, the first time the Herdr window is
  active and visible, once a day, it runs `aws sts get-caller-identity --profile feeds-dyaws`;
  if the session has expired it runs `aws sso login` (the browser opens to approve) and toasts the
  result, with a retry-in-a-tab action on failure. Palette: "AWS SSO login" runs it now. Profile,
  start time, days and on/off are in Mod settings. The day it last ran is in `data/aws-sso/state.json`.
- **Hibernate, resources, live ports, Create worktree, Project settings, t3 actions**: as in
  upstream Orca. Sleep or wake a space from the resource meter; after a restart, lost agents are
  offered for resuming.
- **Keys** (merge `keys.json`):
  - Everywhere: `cmd-g` VS Code, `cmd-shift-e` Excalidraw, `cmd-shift-n` add project,
    `cmd-alt-,` Mod settings.
  - In this layout:
    - `cmd-p` Go to… (`orca-picker`)
    - `cmd-n` new worktree
    - `cmd-shift-a` Agents panel
    - `cmd-shift-b` right panel
    - `cmd-alt-]` / `cmd-alt-[` next / previous space
    - `cmd-]` / `cmd-[` next / previous agent
    - `cmd-w` / `cmd-shift-w` close a tab / pane

## Built from

`layouts/orca.json` and 30 mods in `mods/`. Shipped Herdr mods it uses as-is: `files`, `changes`,
`pane`, `confirm`, `machine-add`, `worktree`, `workspace-chrome` (its icons).

- `orca-chrome`: a modified copy of Herdr's `workspace-chrome` (brand header, collapse button,
  `syncResizable`, the edge strip).
- `orca-picker`: a copy of Herdr's `picker` (Go to…) that names unnamed tabs by their agent's
  topic (without the " - GitHub Copilot" suffix), else the first pane's title or program.
- `chrome-tab-groups`: masahosono's Chrome Tab Groups, modified. It adds icons, tab trees with
  agent topics, worktree nesting and the rail. `props.view`: list (default), `space-menu`,
  `group-menu`.
- From upstream Orca: `better-sidebar` (agents, footer, panel-toggle views), `my-tabs`, `my-pane`,
  `my-status`, `my-menu` (`terminal_menu`), `my-new-menu`, `my-worktree`, `issues`, `new-worktree`,
  `project-settings`, `files-open-with` with `file-icons`, `t3-actions`, `sidebar-nav`,
  `usage-limits`, `live-ports`, `desktop-notifications`, `hibernate`, `resources`, `new-project`,
  `open-vscode`, `excalidraw`. Most of these are modified here.
- Added here: `jira`, `kubernetes`, `aws-sso`, `open-ide`, and Copilot in `usage-limits`
  (`providers/copilot.js`). munza's `better-changes` and `better-config` are bundled.
- Shared state:
  - `sidebar.width`
  - `space.icons` (`{spaceId: emoji}`)
  - `space.colors`
  - `chrome-tab-groups.groups`
  - `usage-limits.prefs` (which providers show)
  - plus upstream Orca's keys
- Programs:
  - `git`, and `gh` logged in (GitHub, worktree badges, Copilot usage)
  - `twg` logged in (Jira)
  - `kubectl` and `k9s` (Kubernetes)
  - `claude` / `codex` CLIs (usage)
  - `lsof`, `ps`, `sysctl`
  - `terminal-notifier` if installed
  - `code`; IntelliJ IDEA / PyCharm apps for Open in IDE

## Watch out

- Don't edit Herdr's shipped mods (`workspace-chrome`, `files`, …). Herdr restores them on start
  and moves your copy to `<name>-edited`. Clone them first (as `orca-chrome` is).
- `resizable` belongs to the row that holds the boundary (`body`), not to `sidebar`.
- A block with `window_drag` swallows presses unless the control calls `cx.stop_propagation()` in
  `on_mouse_down`. The edge strip does this, then tracks the drag with `on_window_mouse_move` /
  `on_window_mouse_up`.
- The rail is any sidebar width under 160px. The tab bar pads `(traffic_lights[0] + 64) / zoom -
  sidebar px` for the lights.
- The Jira mod links to `https://dynamicyield.atlassian.net` until `twg`'s first results give it
  the site they came from.
- `aws-sso` runs `aws` through `$SHELL -ilc`: Herdr's `exec` doesn't load `~/.zshrc`, where the
  corporate CA bundle (`AWS_CA_BUNDLE`) is set, and without it aws fails with
  CERTIFICATE_VERIFY_FAILED. Set your own profile in Mod settings if you don't have `feeds-dyaws`.
- Usage limits warns with "!" when a CLI is installed but can't report usage. Hide that provider
  behind ⚙ in its panel.

## Done when

- `herdr-app check mods/<name>` passes for every mod, `layout.switch {"name":"orca"}` shows the
  layout, and `herdr-app status` lists no errors.
- The header's button folds the sidebar to 44px and back; at 44px the edge doesn't drag.
- Dragging the sidebar's edge in the top bar resizes the sidebar and doesn't move the window.
- Picking an icon in a space's menu shows it on the row and on the rail without renaming the space.
- GitHub and Jira open as tabs; Kubernetes lists your kubectl contexts.
