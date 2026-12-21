// Sidebar nav: Orca-style links above Spaces that open GitHub (as a tab) and Mod settings (as a popup).
// The popup's size and look live in each mod's mod.json `overlay`; mod.open again closes it.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme, run, spaces, focused } from "herdr";

const LINKS = [
  ["issues", "GitHub", "mods/sidebar-nav/issues.svg"],
  ["jira", "Jira", "mods/sidebar-nav/jira.svg"],
  ["kubernetes", "Kubernetes", "mods/sidebar-nav/kubernetes.svg"],
  ["better-config", "Mod settings", "mods/sidebar-nav/settings.svg"],
];

// GitHub and Jira open as tabs in the focused space (reusing an existing one); other mods stay popups.
function open(mod, label) {
  if (mod !== "issues" && mod !== "jira") return run("mod.open", { name: mod });
  const space = spaces().find((s) => s.id === focused()?.space);
  const tab = space?.tabs.find((c) => c.named && c.name === label);
  if (tab) run("tab.select", { id: tab.id });
  else run("tab.new", { name: label, mod });
}

export default class SidebarNav extends View {
  init() {
    this.width = Infinity;
  }

  render() {
    const t = theme(), collapsed = this.width < 160;
    return v_flex().id("sidebar-nav").size_full().px(8).pt(4).gap(1).bg(t.chrome).text_size(13)
      .on_size_change((size, cx) => { if (size.width !== this.width) { this.width = size.width; cx.notify(); } })
      .children(LINKS.map(([mod, label, icon]) =>
        h_flex().id(`nav-${mod}`).h(30).flex_none().px(8).gap(10).items_center().rounded(7).cursor_pointer()
          .when(collapsed, (el) => el.justify_center().px(0))
          .text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground))
          .role("button").accessibility_label(label).tooltip(label)
          .on_click(() => open(mod, label))
          .child(svg(icon).size(16).flex_none())
          .when(!collapsed, (el) => el.child(div().flex_1().min_w(0).truncate().child(label)))));
  }
}
