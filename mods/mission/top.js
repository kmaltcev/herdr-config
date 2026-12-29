// The bar over the panes: the space, its branch with ticket and PR, its tabs, and the side panel's buttons.
// It also carries out close-tab / close-pane (layout:mission keys, my-menu, pane headers), as my-tabs does in orca.
import { div, svg, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { agents, checking, exec, focused, layout, nextCommand, openOverlay, panes, run, settings, shared, spaces, theme, window } from "herdr";
import { issueOf, rev, store, ticketOf } from "./store.js";
import { cleanTitle, prChip, spinner, statusColor, stop, ticketChip } from "./ui.js";
import { openTicket, openView } from "./open.js";
import { moveTab } from "./move.js";

const PANELS = {
  files: ["Files", "mods/files/file.svg"], changes: ["Changes", "mods/changes/changes.svg"],
  graph: ["Graph", "mods/git-graph/icons/graph.svg"], review: ["Review", "mods/reviewer/comment.svg"],
};

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) { const found = find(child, id); if (found) return found; }
  return null;
}

function tabLabel(tab, i) {
  if (tab.named && !/^tb\d+$/.test(tab.name)) return tab.name;
  const mine = agents().filter((a) => a.tab === tab.id), a = mine.find((x) => x.focused) ?? mine[0];
  if (a) return store.agents[a.address]?.name || cleanTitle(a.title) || a.program?.name;
  const p = panes().find((x) => x.tab === tab.id);
  return (p && (p.name || (!p.program?.shell && p.title) || p.program?.name)) || `Tab ${i + 1}`;
}

async function isWorktree(s) {
  const tabs = new Set(s.tabs.map((c) => c.id)), cwd = panes().find((p) => tabs.has(p.tab) && p.cwd)?.cwd || s.folder;
  const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd, on: s.machine });
  const common = await exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd, on: s.machine });
  return top.code === 0 && common.code === 0 && common.stdout.trim() !== `${top.stdout.trim()}/.git`;
}

// Keys ask first; menus and buttons close at once. The last tab of a worktree space removes the worktree instead.
function closeTab(id, cx, ask) {
  const tab = id || focused()?.tab, s = spaces().find((x) => x.tabs.some((c) => c.id === tab));
  if (s && s.tabs.length > 1 && ask) {
    const i = s.tabs.findIndex((c) => c.id === tab);
    return openOverlay({ mod: "confirm", kind: "dialog", width: 400, height: 170, props: {
      title: `Close tab “${tabLabel(s.tabs[i], i)}”?`, detail: "Its terminals end, including any agents running in it.",
      command: { name: "tab.close", args: { id: tab } },
    } });
  }
  if (!s || s.tabs.length > 1) return run("tab.close", { id: tab });
  cx.spawn(async () => {
    if (await isWorktree(s).catch(() => false)) openOverlay({ mod: "my-worktree", kind: "dialog", width: 460, height: 350, props: { space: s.id, action: "remove" } });
    else run("tab.close", { id: tab });
  });
}
function closePane(id, cx, ask) {
  const pane = id || focused()?.pane, p = panes().find((x) => x.pane === pane);
  if (!p || panes().filter((x) => x.tab === p.tab).length > 1) return run("pane.close", pane ? { pane } : {});
  closeTab(p.tab, cx, ask);
}

export class Top {
  init(_props, cx) {
    this.panels = JSON.parse(localStorage.getItem("panels") ?? "{}");
    this.pressed = null;
    if (checking()) return;
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand(), [name, ...rest] = c.split(":"), id = rest.join(":");
        if (name === "close-tab") closeTab(id, cx, !id);
        else if (name === "close-pane") closePane(id, cx, !id);
        else if (["board", "jira"].includes(name)) openView(name);
        else if (name === "k8s") run("mod.open", { name: "kubernetes" });
        else if (name === "move-tab") cx.spawn(() => moveTab(rest[0], rest[1]));
        else if (PANELS[name]) this.togglePanel(name);
      }
    });
  }

  togglePanel(id) {
    const root = layout(), panel = find(root, "panel"), body = find(root, "panel-body");
    if (!body?.children?.some((c) => c.id === id)) return;
    if (!panel.hidden && body.active === id) return run("layout.hide", { id: "panel" });
    run("layout.select", { stack: "panel-body", child: id });
    run("layout.show", { id: "panel" });
  }

  // Each space keeps its own side panel: switching restores it, opening or closing records it.
  syncPanel(space, panel, body) {
    if (!space || !panel) return;
    const now = panel.hidden ? null : body?.active ?? null;
    if (space.id !== this.space) {
      const first = this.space === undefined;
      this.space = space.id; this.pending = null;
      if (!(first && !(space.id in this.panels))) {
        const kept = this.panels[space.id] ?? null, want = body?.children?.some((c) => c.id === kept) ? kept : null;
        if (want !== now) {
          this.pending = { want, until: Date.now() + 1000 };
          if (want) { run("layout.select", { stack: "panel-body", child: want }); run("layout.show", { id: "panel" }); }
          else run("layout.hide", { id: "panel" });
          return;
        }
      }
    }
    if (this.pending) {
      if (this.pending.want !== now && Date.now() < this.pending.until) return;
      this.pending = null;
    }
    if (this.panels[space.id] === now) return;
    this.panels[space.id] = now;
    localStorage.setItem("panels", JSON.stringify(this.panels));
  }

  // This bar moves the window, which would swallow the sidebar's edge here: a strip resizes it instead.
  edgeMove(e) {
    if (!this.edge) return;
    if (e.pressed_button !== "left") { this.edge = null; return; }
    const sb = find(layout(), "sidebar"), px = Math.round(Math.max(sb?.min ?? 44, Math.min(sb?.max ?? 480, this.edge.w + (e.position.x - this.edge.x) / (settings().zoom ?? 1))));
    if (px !== sb?.size?.px) run("layout.resize", { id: "sidebar", px });
  }

  tab(t, space, c, i) {
    const p = panes().find((x) => x.tab === c.id && x.program?.agent) ?? panes().find((x) => x.tab === c.id), icon = p?.program?.icon;
    return h_flex().id(`tab-${c.id}`).h(26).px(9).gap(7).flex_none().items_center().rounded(7).text_size(12)
      .bg(c.active ? t.selected : t.chrome).text_color(c.active ? t.foreground : t.muted).hover((s) => s.bg(t.hover))
      .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); this.pressed = i; store.tabDrag = { id: c.id, space: space.id, mk: space.machine ?? "" }; if (e.click_count === 2) run("tab.rename", { id: c.id }); })
      .on_mouse_up("left", () => {
        const from = this.pressed; this.pressed = null; store.tabDrag = null;
        if (from !== null && from !== i) run("tab.move", { id: space.tabs[from].id, index: i + 1 });
        else run("tab.select", { id: c.id });
      })
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "my-menu", kind: "popup", width: 290, props: { tab: "tab", target: { id: c.id, space: space.id } } }); })
      .when(Boolean(icon), (el) => el.child(p.program.tint ? svg(icon).size(13).flex_none().text_color(t.dim) : image(icon).size(13).flex_none()))
      .child(div().max_w(150).truncate().child(c.zoomed ? `${tabLabel(c, i)} Z` : tabLabel(c, i)))
      .when(c.status === "working", (el) => el.child(spinner(11, statusColor(t, "working"))))
      .when(c.status === "blocked" || c.status === "done", (el) => el.child(div().size(6).flex_none().rounded_full().bg(statusColor(t, c.status))))
      .when(c.active, (el) => el.child(div().id(`close-${c.id}`).text_color(t.dim).hover((s) => s.text_color(t.foreground)).on_mouse_down("left", stop).on_mouse_up("left", stop)
        .on_click((_e, cx) => { cx.stop_propagation(); closeTab(c.id, cx, false); }).child(svg("mods/pane/close.svg").size(11))));
  }

  render() {
    const t = theme(), space = spaces().find((s) => s.active), root = layout(), w = window();
    rev();
    const sidebar = find(root, "sidebar"), panel = find(root, "panel"), body = find(root, "panel-body"), px = sidebar?.size?.px ?? 0;
    this.syncPanel(space, panel, body);
    const lights = w?.platform === "macos" && !w.fullscreen && root?.traffic_lights ? Math.max(14, (root.traffic_lights[0] + 64) / settings().zoom - (sidebar?.hidden ? 0 : px)) : 14;
    const g = store.git[focused()?.cwd] ?? null, key = ticketOf(g?.branch) ?? ticketOf(g?.pr?.title);
    const iconButton = (id, icon, tip, go, on) => div().id(id).size(28).flex_none().flex().items_center().justify_center().rounded(7).bg(on ? t.selected : t.chrome).text_color(on ? t.foreground : t.dim)
      .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(tip).on_mouse_down("left", stop).on_click(go).child(svg(icon).size(15));
    const narrow = !sidebar?.hidden && px < 160;
    return h_flex().relative().size_full().min_w(0).pl(lights).pr(8).gap(8).items_center().bg(t.chrome).border_b(1).border_color(t.border)
      .on_window_mouse_move((e) => this.edgeMove(e)).on_window_mouse_up("left", () => { this.edge = null; this.pressed = null; store.tabDrag = null; })
      .when(Boolean(sidebar) && (sidebar.hidden || narrow), (el) => el.child(iconButton("sidebar-toggle", "mods/workspace-chrome/sidebar.svg", narrow ? "Expand sidebar" : "Show sidebar",
        () => (narrow ? run("layout.resize", { id: "sidebar", px: shared("sidebar.width") >= 160 ? shared("sidebar.width") : 300 }) : run("layout.toggle", { id: "sidebar" })))))
      .child(div().flex_none().max_w(200).truncate().text_size(14).font_semibold().text_color(t.foreground).child(space?.name ?? "Herdr"))
      .when(Boolean(g?.branch), (el) => el.child(div().max_w(180).truncate().text_size(12).text_color(t.dim).child(g.branch)))
      .children([ticketChip(t, "top-ticket", key, issueOf(key), () => openTicket(key)), prChip(t, "top-pr", g?.pr)].filter(Boolean))
      .child(h_flex().id("tab-scroll").flex_1().min_w(0).h_full().items_center().gap(3).overflow_x_scrollbar()
        .when((space?.tabs.length ?? 0) > 1, (el) => el.children(space.tabs.map((c, i) => this.tab(t, space, c, i)))))
      .child(iconButton("tab-new", "mods/mission/icons/plus.svg", "New tab or agent", () => openOverlay({ mod: "my-new-menu", kind: "popup", width: 250, height: 605 })))
      .children((body?.children ?? []).filter((c) => PANELS[c.id]).map((c) => iconButton(`panel-${c.id}`, PANELS[c.id][1], PANELS[c.id][0], () => this.togglePanel(c.id), !panel.hidden && body.active === c.id)))
      .child(h_flex().id("goto").h(26).pl(10).pr(6).gap(8).flex_none().items_center().rounded(7).border_1().border_color(t.border).text_size(12).text_color(t.muted).cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground)).on_mouse_down("left", stop).on_click(() => run("mod.open", { name: "orca-picker" }))
        .child("Go to").child(div().px(4).rounded(4).bg(t.raised).text_size(11).text_color(t.dim).child("⌘P")))
      .when(Boolean(sidebar) && !sidebar.hidden && px > 44, (el) => el.child(div().id("sidebar-edge").absolute().top(0).left(0).h_full().w(5).cursor_col_resize()
        .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); this.edge = { w: px, x: e.position.x }; })));
  }
}
