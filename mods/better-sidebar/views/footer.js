// The sidebar's last lines, as Herdr's own footer: Settings (with the agents list
// toggle at its right end) and Add machine. `agents: false` in props drops the count and the toggle;
// `inline: true` puts both on one line.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, run, updates, layout, props } from "herdr";
import { IconButton } from "./ui.js";
import { findNode } from "./find-node.js";
import { inlineAgents, readAgents, tally, subTree, allSpaceIds } from "./space-agents.js";
import { kidStatus } from "./agents.js";

export class Footer {
  init() {}

  render() {
    const t = theme(), size = props()?.text_size ?? 13;
    const collapsed = (findNode(layout(), "sidebar")?.size?.px ?? Infinity) < 160;
    const showAgents = props()?.agents !== false && !collapsed;
    const agents = findNode(layout(), "agents");
    const row = (id, icon, label, dim, action) => h_flex().id(id).h(28).px(8).gap(9).items_center().rounded(8)
      .text_color(dim ? t.dim : t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)).cursor_pointer()
      .on_click(action).child(svg(`mods/workspace-chrome/${icon}.svg`).size(14).flex_none())
      .when(!collapsed, (el) => el.child(div().min_w(0).truncate().child(label)));
    const inline = props()?.inline === true;
    const machine = row("machine", "plus", "Add machine", true, () => run("mod.open", { name: "machine-add" }));
    return v_flex().id("sidebar-footer").size_full().bg(t.chrome).border_t(1).border_color(t.border).px(8).pt(4).pb(8).text_size(size)
      .child(h_flex().items_center().overflow_hidden()
        .child(row("settings", "settings", "Settings", false, () => run("app.settings")).flex_1().min_w(0)
          .when(Boolean(updates().app.ready), (el) => el.child(div().size(6).rounded_full().bg(t.accent))))
        .when(showAgents && inlineAgents(), (el) => el.child(this.summary(t)))
        .when(showAgents && Boolean(agents), (el) => el.child(IconButton({
          id: "agents-toggle",
          icon: "panel-bottom",
          label: agents.hidden ? "Show agents" : "Hide agents",
          iconSize: 14,
          muted: true,
          onClick: () => run("layout.toggle", { id: agents.id }),
        })))
        .when(inline, (el) => el.child(machine.flex_none())))
      .when(!inline, (el) => el.child(machine));
  }

  // "6 agents" while agents show in spaces, or "3 need you" (orange, goes to the first) when some do.
  summary(t) {
    const view = readAgents();
    const { count, blocked } = tally(view, allSpaceIds());
    if (!count) return div();
    const agents = `${count} agent${count === 1 ? "" : "s"}`;
    // The sidebar is too narrow for both beside Settings: the count moves to the tooltip.
    if (blocked > 0)
      return div().id("needs-you").flex_none().pr(4).text_size(11.5).font_semibold().text_color(t.blocked).cursor_pointer()
        .tooltip(`${agents}. Go to the first one that needs you`).on_click(() => this.goToBlocked(view))
        .child(`${blocked} need${blocked === 1 ? "s" : ""} you`);
    return div().flex_none().pr(4).text_size(11.5).text_color(t.dim).child(agents);
  }

  goToBlocked(view) {
    for (const list of view.bySpace.values())
      for (const a of list) {
        if (a.status === "blocked") return run("pane.focus", { pane: a.pane });
        const sub = subTree(view.all, a.address).find((s) => kidStatus(s.t, view.status) === "blocked");
        if (!sub) continue;
        const pane = view.paneOf.get(sub.t.address);
        return pane ? run("pane.focus", { pane }) : run("terminal.peek", { terminal: sub.t.address });
      }
  }
}
