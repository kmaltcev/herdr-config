// Opens the focused terminal's folder in a JetBrains IDE on this computer (macOS app name from props().app).
// Open it with openOverlay({ mod: "open-ide", kind: "dialog", props: { app: "IntelliJ IDEA" } }).
import { View, div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { closeOverlay, exec, focused, props, spaces, theme } from "herdr";

export default class OpenIde extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.app = props()?.app ?? "IntelliJ IDEA";
    const f = focused();
    const space = spaces().find((s) => s.id === f?.space) ?? spaces().find((s) => s.active);
    this.folder = f?.cwd || space?.folder || "";
    this.error = !this.folder ? "This space has no folder yet." : space?.machine ? "This folder is on another machine." : null;
    if (this.error) return;
    cx.spawn(async (cx) => {
      try {
        const r = await exec("open", ["-a", this.app, this.folder]);
        if (r.code !== 0) throw new Error(r.stderr.trim() || `open exited with ${r.code}`);
        closeOverlay(props().overlay);
      } catch (e) {
        this.error = e?.message ?? String(e);
        cx.notify();
      }
    });
  }

  render() {
    const t = theme();
    return v_flex().id("open-ide").track_focus(this.handle).size_full().p(16).gap(6).justify_center().bg(t.popover).text_size(13)
      .child(div().text_color(this.error ? t.blocked : t.foreground).font_semibold().child(this.error ? `Could not open ${this.app}` : `Opening in ${this.app}…`))
      .child(div().text_size(12).text_color(t.muted).child(this.error ?? this.folder));
  }
}
