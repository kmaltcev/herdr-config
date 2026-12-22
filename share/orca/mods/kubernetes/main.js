// Kubernetes: pick a cluster, then k9s opens in a terminal tab of the focused space (reusing that cluster's tab).
import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme, run, spaces, focused, props, closeOverlay } from "herdr";

const CLUSTERS = [
  ["dev", "1.feeds-dev", "#4ade80"],
  ["stg", "2.feeds-stg", "#facc15"],
  ["prod-us", "3.feeds-prod-us-east-1", "#f87171"],
  ["prod-eu", "4.feeds-prod-eu-central-1", "#f87171"],
];

function start(name, context) {
  const label = `k9s · ${name}`;
  const space = spaces().find((s) => s.id === focused()?.space);
  const tab = space?.tabs.find((c) => c.named && c.name === label);
  if (tab) run("tab.select", { id: tab.id });
  else run("tab.new", { name: label, argv: ["k9s", "--context", context] });
}

export default class Kubernetes extends View {
  render() {
    const t = theme(), { overlay } = props() ?? {};
    return v_flex().id("kubernetes").size_full().p(16).gap(10).bg(t.background).text_color(t.foreground).text_size(13)
      .child(div().text_size(14).font_semibold().child("Open k9s on…"))
      .children(CLUSTERS.map(([name, context, color]) =>
        h_flex().id(`k8s-${name}`).h(46).flex_none().px(14).gap(12).items_center().rounded(8).border_1().border_color(t.border).bg(t.chrome).cursor_pointer()
          .hover((s) => s.bg(t.hover))
          .on_click(() => { closeOverlay(overlay); start(name, context); })
          .child(div().w(8).h(8).rounded(4).flex_none().bg(color))
          .child(v_flex().flex_1().min_w(0)
            .child(div().font_semibold().child(name))
            .child(div().text_size(11).text_color(t.dim).truncate().child(context)))));
  }
}
