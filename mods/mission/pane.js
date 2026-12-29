// A pane's header: name, status pill, what it's doing, its ticket and PR. Buttons on hover.
import { div, svg, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { agents, home, panes, props, run, spaces, theme } from "herdr";
import { describe, issueOf, rev } from "./store.js";
import { cleanTitle, loadColor, pill, prChip, ticketChip } from "./ui.js";
import { openTicket } from "./open.js";

const MOD_NAMES = { issues: "GitHub", jira: "Jira", kubernetes: "Kubernetes" };
const tilde = (p) => { const h = home(); return !p ? "" : p === h ? "~" : p.startsWith(h + "/") ? "~" + p.slice(h.length) : p; };

export class Pane {
  init() { this.hovered = false; }

  button(t, id, icon, command, args) {
    return div().id(id).p(3).rounded(4).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => { cx.stop_propagation(); run(command, args); })
      .child(svg(`mods/my-pane/${icon}.svg`).size(14));
  }

  render() {
    const t = theme(), p = panes().find((x) => x.pane === props()?.pane);
    rev();
    if (!p) return div();
    const pane = p.pane, a = p.terminal ? agents().find((x) => x.address === p.terminal) : null, d = a ? describe(a, p.cwd) : null;
    const name = !p.terminal ? p.name || (p.mod === "mission" && spaces().flatMap((x) => x.tabs).find((x) => x.id === p.tab)?.name) || MOD_NAMES[p.mod] || p.title || p.mod || "mod"
      : p.name || d?.name || (a && cleanTitle(p.title)) || (p.program?.shell && p.program.name) || p.title || p.program?.name || "shell";
    const icon = p.program?.icon;
    return h_flex().id(`pane-head-${pane}`).size_full().px(12).gap(10).items_center().overflow_hidden()
      .bg(p.focused ? t.surface : t.background).border_b(1).border_color(t.border).text_size(12)
      .on_hover((hovered, cx) => { this.hovered = hovered; cx.notify(); })
      .on_click(() => run("pane.focus", { pane }))
      .when(Boolean(icon), (el) => el.child(p.program.tint ? svg(icon).size(14).flex_none().text_color(t.dim) : image(icon).size(14).flex_none()))
      .child(div().flex_shrink_1().min_w(60).max_w(420).truncate().font_semibold().text_color(p.focused ? t.foreground : t.muted).child(name))
      .when(Boolean(p.status), (el) => el.child(pill(t, p.status)))
      .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(p.status === "working" && d?.doing ? d.doing : tilde(p.cwd)))
      .children([d && ticketChip(t, `ph-t-${pane}`, d.ticket, issueOf(d.ticket), () => openTicket(d.ticket)), d && prChip(t, `ph-pr-${pane}`, d.pr)].filter(Boolean))
      .when(d?.ctx != null, (el) => el.child(div().flex_none().text_color(d.ctx >= 70 ? loadColor(t, d.ctx) : t.dim).child(`ctx ${d.ctx}%`)))
      .when(this.hovered, (el) => el.child(h_flex().flex_none().gap(2)
        .child(this.button(t, `ph-r-${pane}`, "split-right", "pane.split", { direction: "right", pane }))
        .child(this.button(t, `ph-d-${pane}`, "split-down", "pane.split", { direction: "down", pane }))
        .child(this.button(t, `ph-z-${pane}`, p.zoomed ? "unzoom" : "zoom", "pane.zoom", { pane }))
        .child(this.button(t, `ph-x-${pane}`, "close", `mission.close-pane:${pane}`, {}))));
  }
}
