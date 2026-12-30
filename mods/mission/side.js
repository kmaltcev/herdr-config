// The sidebar: spaces with their tabs and agents, in herdr-mod's spirit. Colors, groups, drag and drop and menus are
// chrome-tab-groups' (groups.js); this file draws the rows and adds what agents, git, Jira and the clusters say.
import { div, svg, image } from "gpui-kit";
import { ScrollHandle, h_flex, v_flex } from "gpui-base";
import { agents, openOverlay, run, setAgentOrder, shared, spaces, terminals, theme } from "herdr";
import { ChromeTabGroups, ICON, KEY_COLORS, iconOf, leadingEmoji, paneLabel, panesByTab } from "./groups.js";
import { CLUSTERS, describe, issueOf, rev, store } from "./store.js";
import { age, bar, tint, cleanTitle, loadColor, pill, prChip, spinner, statusColor, ticketChip, tile } from "./ui.js";
import { VIEW_ICONS, VIEW_NAMES, openK9s, openTicket, revive } from "./open.js";
import { moveTab } from "./move.js";

const DISMISSED = "lost.dismissed";

export class Side extends ChromeTabGroups {
  init(given, cx) {
    this.scroll = ScrollHandle.new();
    return super.init(given, cx);
  }
  spaceMark(space, rail) {
    return tile(theme(), iconOf(space.id) || leadingEmoji(space.name) || space.name, (shared(KEY_COLORS) || {})[space.id], rail ? 20 : 21);
  }
  shownName(space) {
    const emoji = leadingEmoji(space.name);
    return emoji ? space.name.slice(emoji.length).trimStart() : space.name;
  }

  // ------------------------------------------------------------ dragging tabs
  // Spaces and groups drag as in groups.js. A tab drags from its row here or from the top bar (store.tabDrag).

  pressTab(space, tab, mk, e) {
    this.resetPointer();
    this.press = { kind: "tab", id: tab.id, space: space.id, mk, x: e.position.x, y: e.position.y };
  }
  // A release outside the list is only seen as the next move without the button.
  released(e, cx) {
    if (e.pressed_button === "left") return false;
    if (this.drag || this.press) { this.resetPointer(); cx.notify(); }
    return true;
  }
  rowMove(info, e, cx) {
    if (!this.drag && store.tabDrag && e.pressed_button === "left") this.drag = { kind: "tab", ...store.tabDrag };
    if (this.drag?.kind !== "tab") return super.rowMove(info, e, cx);
    const d = this.drag;
    if (info.kind === "group" || (d.mk !== undefined && info.mk !== d.mk)) return this.setTarget(null, cx);
    if (info.kind === "space") return this.setTarget(info.spaceId === d.space ? null : { kind: "into", space: info.spaceId }, cx);
    const after = info.after || (info.single && e.local_position.y >= ((e.bounds && e.bounds.height) || 26) / 2);
    this.setTarget(info.tab === d.id ? null : { kind: "beside", space: info.spaceId, tab: info.tab, after: Boolean(after) }, cx);
  }
  endMove(cx) {
    if (this.drag?.kind === "tab") this.setTarget(null, cx);
    else super.endMove(cx);
  }
  finishDrag(cx) {
    const d = this.drag, to = this.target;
    store.tabDrag = null;
    if (d?.kind !== "tab") return super.finishDrag(cx);
    this.resetPointer();
    cx.notify();
    if (!to) return;
    const tabs = (spaces().find((s) => s.id === to.space)?.tabs ?? []).filter((c) => c.id !== d.id);
    const at = to.kind === "beside" ? tabs.findIndex((c) => c.id === to.tab) + (to.after ? 1 : 0) : tabs.length;
    cx.spawn(() => moveTab(d.id, to.space, tabs[at]?.id ?? null));
  }

  spaceRow(space, ctx) {
    const t = theme(), g = this.git[space.id] ?? {}, child = Boolean(ctx.connector), shut = this.shut.has(space.id);
    const info = { mk: ctx.mk, kind: "space", spaceId: space.id, groupId: ctx.groupId, blockKey: ctx.blockKey, firstRow: ctx.firstRow };
    const branch = g.branch || space.branch || "", main = ["main", "master"].includes(branch);
    return h_flex().id(`sp-${space.id}`).relative().h(child ? 30 : 34).pl(child ? 18 : 8).pr(6).gap(10).items_center().rounded(10).cursor_pointer()
      .when(this.target?.kind === "into" && this.target.space === space.id, (el) => el.bg(tint(t.accent, "33")))
      .hover((s) => s.bg(t.hover))
      .on_mouse_down("left", (e) => this.pressSpace(space, ctx.tree, ctx.mk, e))
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); this.resetPointer(); this.openSpaceMenu(space, ctx.groupId, ctx.mk); })
      .on_mouse_up("left", (_e, cx) => {
        if (this.drag || !this.press || this.press.id !== space.id) return;
        this.resetPointer();
        // The shown space folds and unfolds; another one is just gone to.
        if (space.active || shut) this.toggleShut(space.id);
        if (!space.active) run("space.select", { id: space.id });
        cx.notify();
      })
      .on_mouse_move((e, cx) => this.rowMove(info, e, cx))
      .when(child, (el) => el.child(svg(ICON("branch")).size(12).flex_none().text_color(t.dim)))
      .child(this.spaceMark(space, false))
      .child(div().flex_1().min_w(40).truncate().text_size(12.5).font_semibold().text_color(t.foreground).child(this.shownName(space)))
      .when(shut && (space.status === "blocked" || space.status === "done"), (el) => el.child(div().size(7).flex_none().rounded_full().bg(statusColor(t, space.status))))
      .when(shut && space.status === "working", (el) => el.child(spinner(11, statusColor(t, "working"))))
      .child(h_flex().flex_none().gap(6).text_size(11)
        .when(Boolean(branch) && !(main && g.ahead) && !space.name.includes(branch), (el) => el.child(div().max_w(96).truncate().text_color(t.dim).child(branch)))
        .when(Boolean(g.ahead), (el) => el.child(div().text_color(t.ansi2).child(`↑${g.ahead}`)))
        .when(Boolean(g.behind), (el) => el.child(div().text_color(t.ansi1).child(`↓${g.behind}`))))
      .child(this.iconButton(`spfold-${space.id}`, shut ? "chevron-right" : "chevron-down", shut ? "Expand space" : "Collapse space", () => this.toggleShut(space.id), t.dim, 18));
  }

  tabRows(space, ctx, byTab) {
    const t = theme(), inset = ctx.connector ? 18 : 8;
    const at = { mk: ctx.mk, kind: "tabs", spaceId: space.id, groupId: ctx.groupId, blockKey: ctx.blockKey, firstRow: false };
    const all = agents();
    return [...space.tabs].sort((a, b) => a.index - b.index).map((tab, i) => {
      const ps = byTab.get(tab.id) ?? [], key = `t:${tab.id}`, folded = this.shut.has(key);
      const name = tab.named && !/^tb\d+$/.test(tab.name) ? tab.name : `Tab ${i + 1}`;
      // A tab holding one pane that is no agent (k9s, a shell, a view) is one row.
      const only = ps.length === 1 && !all.some((a) => a.address === ps[0].terminal) ? ps[0] : null;
      const info = { ...at, tab: tab.id, single: Boolean(only) || folded }, icon = only?.program?.icon;
      const lit = only && space.active && tab.active;
      const head = h_flex().id(`tabhead-${tab.id}`).h(24).pl(inset).pr(8).gap(6).items_center().rounded(8).cursor_pointer().text_size(11)
        .text_color(space.active && tab.active ? t.muted : t.dim).when(Boolean(lit), (el) => el.bg(t.selected).text_color(t.foreground)).hover((s) => s.bg(t.hover))
        .on_mouse_down("left", (e) => this.pressTab(space, tab, ctx.mk, e))
        .on_mouse_move((e, cx) => this.rowMove(info, e, cx))
        .on_mouse_down("right", (_e, cx) => {
          cx.stop_propagation(); this.resetPointer();
          openOverlay({ mod: "my-menu", kind: "popup", width: 290, props: { tab: "tab", target: { id: tab.id, space: space.id } } });
        })
        .on_click((_e, cx) => {
          if (this.drag) return;
          // A heading only folds; its rows are what goes to the tab.
          if (only) this.selectPane(space, tab, null);
          else this.toggleShut(key);
          cx.notify();
        })
        .child(only ? (!icon ? svg(VIEW_ICONS[tab.name] ?? ICON("terminal")).size(12).flex_none().text_color(t.dim) : only.program.tint ? svg(icon).size(12).flex_none().text_color(t.dim) : image(icon).size(12).flex_none()) : svg(ICON(folded ? "chevron-right" : "chevron-down")).size(12).flex_none().text_color(t.dim))
        .child(div().flex_1().min_w(0).truncate().child(only && !tab.named ? VIEW_NAMES[only.props?.view] ?? paneLabel(only) : name))
        .when(folded && tab.status === "working", (el) => el.child(spinner(10, statusColor(t, "working"))))
        .when(folded && ["blocked", "done"].includes(tab.status), (el) => el.child(div().size(7).flex_none().rounded_full().bg(statusColor(t, tab.status))));
      const line = this.target?.kind === "beside" && this.target.tab === tab.id ? this.target : null;
      return v_flex().relative().gap(1).when(this.drag?.kind === "tab" && this.drag.id === tab.id, (el) => el.opacity(0.4)).child(head)
        .when(!folded && !only, (el) => el.children(ps.map((p) => this.paneRow(space, tab, p, all.find((a) => a.address === p.terminal), { ...info, after: true }, inset + 10))))
        .when(Boolean(line), (el) => el.child(this.line(line.after)));
    });
  }

  paneRow(space, tab, p, a, info, inset) {
    const t = theme(), lit = space.active && tab.active && p.focused;
    const row = v_flex().id(`pane-${p.pane}`).pl(inset).pr(8).gap(4).rounded(10).cursor_pointer()
      .bg(lit ? t.selected : "#00000000").hover((s) => s.bg(lit ? t.selected : t.hover))
      .on_mouse_down("left", (e) => this.pressTab(space, tab, info.mk, e))
      .on_mouse_move((e, cx) => this.rowMove(info, e, cx))
      .on_click((_e, cx) => { if (this.drag) return; this.selectPane(space, tab, p); cx.notify(); });
    if (!a) {
      const icon = p.program?.icon;
      return row.h(24).justify_center().child(h_flex().gap(8).items_center().text_size(11).text_color(lit ? t.foreground : t.muted)
        .child(!icon ? svg(ICON("terminal")).size(13).flex_none().text_color(t.dim) : p.program.tint ? svg(icon).size(13).flex_none().text_color(t.dim) : image(icon).size(13).flex_none())
        .child(div().flex_1().min_w(0).truncate().child(paneLabel(p))));
    }
    const d = describe(a, p.cwd), asks = a.status === "blocked" ? d.ask : null;
    const note = asks ? asks.what || asks.command || asks.kind : a.status === "working" ? d.doing : "";
    const chips = [ticketChip(t, `s-t-${p.pane}`, d.ticket, issueOf(d.ticket), () => openTicket(d.ticket)), prChip(t, `s-pr-${p.pane}`, d.pr)].filter(Boolean);
    const kids = terminals().filter((x) => x.parent === a.address && !x.pane);
    return row.py(6)
      .child(h_flex().gap(8).items_center()
        .child(div().flex_1().min_w(0).truncate().text_size(12).font_semibold().text_color(t.foreground).child(p.name || d.name || cleanTitle(p.title) || a.program?.name || "Agent"))
        .when(a.app !== "copilot" && Boolean(a.program?.icon), (el) => el.child(a.program.tint ? svg(a.program.icon).size(12).flex_none().text_color(t.dim) : image(a.program.icon).size(12).flex_none())))
      .child(h_flex().gap(10).items_center().text_size(10.5).text_color(t.dim)
        .child(pill(t, a.status, { small: true }))
        .when(d.ctx != null, (el) => el.child(div().flex_none().text_color(d.ctx >= 70 ? loadColor(t, d.ctx) : t.dim).child(`ctx ${d.ctx}%`)))
        .child(div().flex_1()).child(div().flex_none().child(age(a.since))))
      .when(Boolean(note), (el) => el.child(div().truncate().text_size(10.5).text_color(asks ? t.ansi3 : t.dim).child(note)))
      .when(chips.length > 0, (el) => el.child(h_flex().gap(6).overflow_hidden().children(chips)))
      .children(kids.map((k) => h_flex().id(`kid-${k.address}`).h(20).gap(6).items_center().rounded(5).text_size(10.5).text_color(t.muted).hover((s) => s.text_color(t.foreground))
        .tooltip("Look inside")
        .on_click((_e, cx) => { cx.stop_propagation(); run("terminal.peek", { terminal: k.address }); })
        .child(div().flex_none().text_color(t.dim).child("↳")).child(div().flex_1().min_w(0).truncate().child(k.name || cleanTitle(k.title) || k.address))
        .child(k.status === "working" ? spinner(10, statusColor(t, "working")) : div().size(6).flex_none().rounded_full().bg(statusColor(t, k.status)))));
  }

  // ------------------------------------------------------------ below the list

  lost() {
    const gone = new Set(JSON.parse(localStorage.getItem(DISMISSED) ?? "[]"));
    return store.lost.filter((s) => !gone.has(s.sid));
  }
  dismiss(sid) {
    localStorage.setItem(DISMISSED, JSON.stringify([...JSON.parse(localStorage.getItem(DISMISSED) ?? "[]"), sid].slice(-100)));
  }

  lostList(t) {
    const list = this.lost();
    if (!list.length) return null;
    // Revived ones leave the list at once, before the collector sees them running.
    const back = (s) => { this.dismiss(s.sid); revive(s); };
    return v_flex().flex_none().px(8).py(8).gap(2).border_t(1).border_color(t.border)
      .child(h_flex().h(26).px(8).gap(8).items_center().text_size(11.5)
        .child(div().flex_1().text_color(t.muted).child(`Lost agents ${list.length}`))
        .child(h_flex().id("revive-all").h(22).px(8).items_center().rounded(6).border_1().border_color(t.input).text_size(11.5).text_color(t.muted).cursor_pointer()
          .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Reopen their sessions where they stopped")
          .on_click((_e, cx) => { list.forEach(back); cx.notify(); }).child("Revive all")))
      .children(list.slice(0, 4).map((s) => h_flex().id(`lost-${s.sid}`).h(26).px(8).gap(8).items_center().rounded(8).cursor_pointer().text_size(11.5).text_color(t.muted)
        .hover((x) => x.bg(t.hover)).tooltip(`Reopen in ${s.cwd}`).on_click((_e, cx) => { back(s); cx.notify(); })
        .child(div().size(7).flex_none().rounded_full().border_1().border_color(t.ansi1))
        .child(div().flex_1().min_w(0).truncate().child(s.name || s.cwd)).child(div().flex_none().text_color(t.dim).child(age(s.at)))
        .child(this.iconButton(`lostx-${s.sid}`, "close", "Forget it", () => this.dismiss(s.sid), t.dim, 18))));
  }

  clusters(t) {
    return h_flex().id("clusters").h(26).px(3).gap(4).items_center().text_size(10.5)
      .children(CLUSTERS.map((c) => {
        const k = store.k8s[c.id], bad = k?.pods?.filter((p) => p.level === "bad").length ?? 0, warn = k?.pods?.filter((p) => p.level === "warn").length ?? 0;
        const color = !k || (k.error && !k.pods) ? t.dim : bad ? t.ansi1 : warn ? t.ansi3 : t.ansi2;
        const tip = !k ? `${c.id}: loading` : k.error ? `${c.id}: ${k.error}` : `${c.id}: ${k.pods.length} pods, ${bad} failing, ${warn} to watch`;
        return h_flex().id(`cl-${c.id}`).h(22).px(5).gap(5).items_center().rounded(6).cursor_pointer().hover((s) => s.bg(t.hover)).tooltip(`${tip}. Click for k9s`).on_click(() => openK9s(c)).child(div().size(7).rounded_full().when(!k?.error, (el) => el.bg(color)).when(Boolean(k?.error), (el) => el.border_1().border_color(color)))
          .child(div().text_color(t.muted).child(c.id)).when(bad > 0, (el) => el.child(div().text_color(t.ansi1).child(String(bad))));
      }));
  }

  quota(t) {
    const rows = [];
    for (const [name, p] of Object.entries(shared("usage-limits.state") ?? {})) {
      const report = p?.report?.status === "ok" ? p.report : p?.lastGood;
      for (const w of report?.windows ?? []) if (typeof w.percent === "number") rows.push([name, w]);
    }
    return rows.map(([name, w]) => h_flex().id(`quota-${name}-${w.id ?? w.short}`).h(22).px(8).gap(10).items_center().text_size(10.5).text_color(t.muted)
      .tooltip(`${name}: ${w.long}${w.resetsAt ? `, resets ${new Date(w.resetsAt * 1000).toLocaleDateString()}` : ""}`)
      .child(div().flex_none().child(`${rows.length > 1 ? name : "quota"} ${w.short}`)).child(bar(t, w.percent, loadColor(t, w.percent))).child(div().flex_none().text_color(loadColor(t, w.percent)).child(`${Math.round(w.percent)}%`)));
  }

  renderList(model) {
    const t = theme(), byTab = panesByTab(), multi = model.length > 1, rows = [], order = [];
    let shownAt = -1, shownId = null;
    rev();
    for (const m of model) {
      for (const b of m.blocks) for (const e of b.entries) for (const s of [e.space, ...e.children]) {
        for (const tab of [...s.tabs].sort((a, b) => a.index - b.index)) for (const p of byTab.get(tab.id) ?? []) if (p.terminal) order.push(p.terminal);
      }
      if (multi) rows.push(this.machineHeader(m));
      if (multi && this.machineFolded.has(m.mk)) continue;
      for (const b of m.blocks) {
        const on = b.entries.flatMap((e) => [e.space, ...e.children]).find((s) => s.active);
        if (on) { shownAt = rows.length; shownId = on.id + (on.tabs.find((c) => c.active)?.id ?? ""); }
        rows.push(this.renderBlock(b, m, byTab));
      }
    }
    // Going to a space or tab brings its space into view; after that the list stays where the person scrolls it.
    if (shownId && shownId !== this.scrolledTo) { this.scrolledTo = shownId; this.scroll.scroll_to_item(shownAt); }
    const live = new Set(agents().map((a) => a.address));
    setAgentOrder(order.filter((x) => live.has(x)));
    const endLine = this.target?.kind === "line" && this.target.at === "end";
    rows.push(div().id("space-end").relative().flex_1().min_h(24).on_mouse_move((_e, cx) => this.endMove(cx)).when(endLine, (el) => el.child(this.line(false))));
    return v_flex().id("root").on_size_change((size, cx) => this.onSize(size, cx)).size_full().bg(t.chrome).text_size(12)
      .on_window_mouse_move((e, cx) => { this.released(e, cx); })
      .child(h_flex().h(36).flex_none().pl(16).pr(8).gap(2).items_center()
        .child(div().flex_1().min_w(0).truncate().text_size(11.5).font_semibold().text_color(t.foreground).child("Spaces & Agents"))
        .child(this.iconButton("new-group", "group-plus", "New group", (cx) => this.openNewGroup("", cx), t.dim, 24))
        .child(this.iconButton("new-space", "plus", "New space", () => this.newSpace(""), t.dim, 24)))
      .child(v_flex().id("space-list").flex_1().min_h(0).overflow_y_scrollbar().track_scroll(this.scroll).px(8).gap(4)
        .on_mouse_down("left", (_e, cx) => { if (this.drag) { this.resetPointer(); cx.notify(); } })
        .on_mouse_move((e, cx) => this.listMove(e, cx)).on_mouse_up("left", (_e, cx) => this.finishDrag(cx))
        .children(rows))
      .children([this.lostList(t)].filter(Boolean))
      .child(v_flex().flex_none().px(8).py(6).gap(2).border_t(1).border_color(t.border).child(this.clusters(t)).children(this.quota(t)));
  }
}
