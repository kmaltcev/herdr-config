// The links above the sidebar's list, each with a count worth knowing.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, focused, run, spaces, theme } from "herdr";
import { rev, store } from "./store.js";
import { openView } from "./open.js";

function openGithub() {
  const space = spaces().find((s) => s.id === focused()?.space), tab = space?.tabs.find((c) => c.named && c.name === "GitHub");
  if (tab) run("tab.select", { id: tab.id });
  else run("tab.new", { name: "GitHub", mod: "issues" });
}

export class Nav {
  init() { this.width = Infinity; }
  render() {
    const t = theme(), narrow = this.width < 160;
    rev();
    const blocked = agents().filter((a) => a.status === "blocked").length;
    const open = store.jira.issues.filter((i) => i.status?.statusCategory?.key === "indeterminate").length;
    const links = [
      ["board", "Mission", "mods/mission/icons/mission.svg", () => openView("board"), blocked, t.ansi1, "agents need you"],
      ["jira", "Jira", "mods/sidebar-nav/jira.svg", () => openView("jira"), open, t.ansi4, "in progress"],
      ["k8s", "Kubernetes", "mods/sidebar-nav/kubernetes.svg", () => run("mod.open", { name: "kubernetes" })],
      ["github", "GitHub", "mods/sidebar-nav/issues.svg", openGithub],
      ["settings", "Mod settings", "mods/sidebar-nav/settings.svg", () => run("mod.open", { name: "better-config" })],
    ];
    return v_flex().id("nav").size_full().px(8).pt(4).gap(1).bg(t.chrome).text_size(12)
      .on_size_change((size, cx) => { if (size.width !== this.width) { this.width = size.width; cx.notify(); } })
      .children(links.map(([id, label, icon, go, count, color, what]) =>
        h_flex().id(`nav-${id}`).relative().h(28).flex_none().px(8).gap(10).items_center().rounded(8).cursor_pointer().text_color(t.muted)
          .when(narrow, (el) => el.justify_center().px(0)).hover((s) => s.bg(t.hover).text_color(t.foreground))
          .role("button").accessibility_label(label).tooltip(count ? `${label}: ${count} ${what}` : label).on_click(go)
          .child(svg(icon).size(15).flex_none())
          .when(!narrow, (el) => el.child(div().flex_1().min_w(0).truncate().child(label)))
          .when(!narrow && count > 0, (el) => el.child(div().flex_none().text_size(11).text_color(color).child(String(count))))
          .when(narrow && count > 0, (el) => el.child(div().absolute().top(4).right(4).size(6).rounded_full().bg(color)))));
  }
}
