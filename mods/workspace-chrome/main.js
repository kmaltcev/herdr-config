import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, run, props, window, shared, setShared, updates, layout, settings } from "herdr";

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// The sidebar's rail goes by its width, not a flag: dragging its edge narrows it too.
const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;

// The rail's edge can't be dragged; only the toggle changes its width.
function syncResizable() {
  const tree = layout();
  const sb = find(tree, "body");
  if (!sb) return;
  const want = (find(tree, "sidebar")?.size?.px ?? Infinity) > 44;
  if ((sb.resizable !== false) === want) return;
  sb.resizable = want;
  run("layout.set", { layout: tree });
}

// To the 44px rail, or back to the width it had.
function toggleSidebar() {
  const width = find(layout(), "sidebar")?.size?.px;
  if (!narrow()) setShared("sidebar.width", width);
  // Mods edited before the rail went by width still read the flag.
  setShared("sidebar.collapsed", !narrow());
  run("layout.resize", { id: "sidebar", px: narrow() ? (shared("sidebar.width") ?? 268) : 44 });
}

// The top bar moves the window, which would swallow the sidebar's resize edge there:
// a thin strip on the edge stops that press and resizes the sidebar itself.
function edgeStrip(view, id, side) {
  const sb = find(layout(), "sidebar");
  const px = sb?.size?.px;
  if (!sb || sb.hidden || !(px > 44)) return null;
  return div().id(id).absolute().top(0).h_full().w(5).cursor_col_resize()
    .when(side === "right", el => el.right(0)).when(side === "left", el => el.left(0))
    .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); view.edge = { w: px, x: e.position.x }; });
}
function edgeMove(view, e) {
  if (!view.edge) return;
  if (e.pressed_button !== "left") { view.edge = null; return; }
  const sb = find(layout(), "sidebar");
  const px = Math.round(Math.max(sb?.min ?? 44, Math.min(sb?.max ?? 480, view.edge.w + (e.position.x - view.edge.x) / (settings().zoom ?? 1))));
  if (px !== sb?.size?.px) run("layout.resize", { id: "sidebar", px });
}

export default class WorkspaceChrome extends View {
  button(id, label, action) {
    const t = theme();
    return div().id(id).size(26).flex_none().flex().items_center().justify_center().rounded(6).text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(action).child(label);
  }
  render() {
    const t = theme();
    const collapsed = narrow();
    syncResizable();
    if (props()?.footer) {
      const row = (id, icon, label, dim, action) => h_flex().id(id).h(28).px(8).gap(9).items_center().rounded(8)
        .when(collapsed, el => el.relative().w(32).px(0).justify_center().tooltip(label))
        .text_color(dim ? t.dim : t.muted).hover(s => s.bg(t.hover).text_color(t.foreground)).cursor_pointer()
        .on_click(action).child(svg(`mods/workspace-chrome/${icon}.svg`).size(14))
        .when(!collapsed, el => el.child(label));
      const { app, mode } = updates();
      const dot = div().size(6).rounded_full().bg(t.accent);
      return v_flex().size_full().bg(t.chrome).border_t(1).border_color(t.border).px(8).pt(4).pb(8).text_size(13)
        .when(collapsed, el => el.px(0).items_center())
        .child(row("settings", "settings", "Settings", false, () => run("app.settings"))
          .when(Boolean(app.ready || (app.available && !(mode === "auto" && app.downloading))), el => el.child(collapsed ? dot.absolute().top(5).right(6) : dot)))
        .child(row("machine", "plus", "Add machine", true, () => run("mod.open", { name: "machine-add" })));
    }
    return h_flex().relative().size_full().bg(t.chrome).border_b(1).border_color(t.border).pl(collapsed ? 6 : 14).pr(10).gap(4).items_center().text_size(13.5)
      .when(window()?.platform === "macos" && !window()?.fullscreen && !collapsed, el => el.pl(76))
      .when(!collapsed, el => el.child(h_flex().flex_1().gap(8).items_center().child(image("frame/welcome/herdr.png").size(20).rounded(5)).child(div().font_semibold().text_color(t.foreground).child("Herdr"))))
      .when(!collapsed, el => el.child(this.button("search", svg("mods/workspace-chrome/search.svg").size(15), () => run("mod.open", { name: "picker" }))))
      // Shrinks the sidebar to an icon rail and back; the tab bar button hides it entirely.
      // On the macOS rail the traffic lights fill the row; the tab bar button widens it.
      .when(!(collapsed && window()?.platform === "macos"), el => el.child(this.button("sidebar-toggle", svg(`mods/workspace-chrome/${collapsed ? "sidebar" : "sidebar-collapse"}.svg`).size(15), toggleSidebar)
        .tooltip(collapsed ? "Expand sidebar" : "Collapse to icons")))
      .on_window_mouse_move((e) => edgeMove(this, e))
      .on_window_mouse_up("left", () => { this.edge = null; })
      .children([edgeStrip(this, "sidebar-edge", "right")].filter(Boolean));
  }
}
