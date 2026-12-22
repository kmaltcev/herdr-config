// A file in its own tab, opened by panel.js with props { role: "viewer", file (absolute), on }.
// Markdown renders formatted (Source toggles to text); other files show as read-only code.
import { div } from "gpui-kit";
import { v_flex, h_flex, Editor, EditorState, TextView } from "gpui-base";
import { props, readTextFile, writeTextFile, exec, watchFolder, theme, settings, focused, spaces } from "herdr";
import { openFile } from "./tabs.js";
import { syntaxColors, languageFor } from "./syntax.js";

const LIMIT = 400000;
const isMarkdown = path => /\.(md|markdown|mdx)$/i.test(path ?? "");
const dirname = path => path.slice(0, path.lastIndexOf("/")) || "/";

// A relative or absolute link, resolved against the current file's folder.
function resolve(file, href) {
  let p;
  try { p = decodeURIComponent(href.split("#")[0]); } catch { return null; }
  if (!p) return null;
  const parts = [];
  for (const s of (p.startsWith("/") ? p : `${dirname(file)}/${p}`).split("/")) {
    if (!s || s === ".") continue;
    if (s === "..") parts.pop(); else parts.push(s);
  }
  return "/" + parts.join("/");
}

// A plain class: main.js (the View) owns it and forwards init, render and close.
export default class Viewer {
  init(_props, cx) {
    const p = props() ?? {};
    this.on = p.on ?? null;
    this.file = p.file; this.source = false;
    if (!this.file) { this.error = "No file to show"; return; }
    this.load(cx);
    this.watch(cx);
  }

  load(cx) {
    const file = this.file;
    cx.spawn(async cx => {
      try {
        const raw = await readTextFile(file, { on: this.on });
        if (this.closed || this.file !== file) return;
        if (raw === null) { this.error = "This file is no longer available"; return; }
        if (raw.includes("\0")) { this.error = "Binary file · no text preview"; return; }
        const text = raw.length > LIMIT ? raw.slice(0, LIMIT) + "\n… (file truncated)" : raw;
        if (this.code && (text === this.text || this.dirty)) return;
        const syntax = await syntaxColors();
        if (this.closed || this.file !== file) return;
        this.code?.release();
        this.text = text; this.error = null; this.dirty = false; this.saveError = null;
        this.editable = !this.on && raw.length <= LIMIT;
        this.code = EditorState.new({ language: languageFor(file), readonly: !this.editable, value: text,
          font_family: settings().font_family, font_size: 12,
          tab_size: 4, hard_tabs: /^\t/m.test(text),
          syntax });
        this.code.on("change", (_e, cx) => {
          const dirty = this.code.value() !== this.text;
          if (dirty !== this.dirty) { this.dirty = dirty; cx.notify(); }
        });
      } catch { if (this.file === file) this.error = "Cannot preview this file (binary, too large, or unreadable)"; }
      finally { if (!this.closed) cx.notify(); }
    });
  }

  // The file on disk changes only here, through the expected-text guard, so an outside edit is never overwritten.
  save(cx) {
    const file = this.file, code = this.code;
    if (!file || !code || !this.editable || !this.dirty || this.busy) return;
    const text = code.value(), expected = this.text;
    this.busy = true; this.saveError = null; cx.notify();
    cx.spawn(async cx => {
      try {
        await writeTextFile(file, text, expected);
        if (this.code === code) { this.text = text; this.dirty = code.value() !== text; }
      } catch (e) { if (this.code === code) this.saveError = String(e?.message ?? e).includes("changed") ? "File changed on disk · not saved" : "Could not save"; }
      finally { this.busy = false; cx.notify(); }
    });
  }

  // Runs Prettier on a temporary copy and loads the result into the editor; the file on disk is untouched until Save.
  format(cx) {
    const file = this.file, code = this.code;
    if (!file || !code || !this.editable || this.busy) return;
    this.busy = true; this.saveError = null; cx.notify();
    cx.spawn(async cx => {
      try {
        const dir = `/tmp/herdr-format-${Date.now()}`, tmp = `${dir}/${file.split("/").pop()}`;
        await exec("mkdir", ["-p", dir]);
        try {
          await writeTextFile(tmp, code.value(), null);
          const script = 'if command -v prettier >/dev/null 2>&1; then prettier --tab-width 4 --write "$1"; else npx --yes prettier --tab-width 4 --write "$1"; fi';
          const r = await exec("sh", ["-c", script, "format", tmp], { cwd: dir, timeout: 120000 });
          if (r.code !== 0) { this.saveError = "No formatter for this file type"; return; }
          const text = await readTextFile(tmp);
          if (this.code === code && text !== null && text !== code.value()) code.set_value(text);
        } finally { await exec("rm", ["-rf", dir]).catch(() => null); }
      } catch { if (this.code === code) this.saveError = "Could not format"; }
      finally { this.busy = false; cx.notify(); }
    });
  }

  // Local files reload when saved elsewhere; watchFolder only works on this machine.
  watch(cx) {
    if (this.on) return;
    const dir = dirname(this.file);
    if (this.watching === dir) return;
    this.watching = dir;
    cx.spawn(async cx => {
      try {
        while (!this.closed && this.watching === dir) {
          const changed = await watchFolder(dir);
          if (this.closed || this.watching !== dir) return;
          if (changed.some(c => c.endsWith(this.file) || this.file.startsWith(c + "/"))) this.load(cx);
        }
      } catch { if (this.watching === dir) this.watching = null; }
    });
  }

  // Linked files open in their own tab, like clicks in the Files panel.
  followLink(url, cx) {
    if (/^(https?|mailto):/i.test(url)) return cx.open_url(url);
    const next = resolve(this.file, url);
    if (!next || next === this.file) return;
    const space = focused()?.space ?? spaces().find(s => s.active)?.id;
    openFile({ file: next, on: this.on, space }, cx);
  }

  body(t) {
    if (!this.code) return div().p(16).text_color(t.dim).child(this.error || "Loading file…");
    if (!isMarkdown(this.file) || this.source) return Editor.new(this.code).flex_1().min_h(0);
    return v_flex().id(`fow-md-${this.file}`).flex_1().min_h(0).overflow_y_scrollbar().px(24).py(16)
      .child(TextView.markdown(`fow-md-view-${this.file}`, this.text).selectable(true).scrollable(false).w_full()
        .text_size(14).text_color(t.foreground).on_link_click((url, cx) => this.followLink(url, cx)));
  }

  button(id, label, t, action) {
    return div().id(id).flex_none().px(8).h(24).flex().items_center().rounded(6).text_size(12).text_color(t.muted)
      .cursor_pointer().hover(s => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => action(cx)).child(label);
  }

  render(_cx) {
    const t = theme();
    const bad = Boolean(this.saveError), edit = Boolean(this.code) && this.editable;
    return v_flex().id("fow-viewer").size_full().min_h(0).bg(t.background).text_color(t.foreground).text_size(13)
      .on_key_down((e, cx) => { if (e.keystroke === "cmd-s" || e.keystroke === "ctrl-s") this.save(cx); })
      .child(h_flex().h(36).flex_none().px(10).gap(6).items_center().border_b(1).border_color(t.border)
        .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(bad ? t.blocked : t.dim)
          .child(bad ? this.saveError : (this.dirty ? "● " : "") + (this.file ?? "")))
        .when(edit && (!isMarkdown(this.file) || this.source), el => el.child(this.button("fow-format", "Format", t, cx => this.format(cx))))
        .when(edit, el => el.child(div().id("fow-save").px(8).h(24).flex_none().flex().items_center().rounded(6).text_size(12)
          .text_color(this.dirty ? t.accent : t.dim).when(Boolean(this.dirty), el => el.cursor_pointer().on_click((_e, cx) => this.save(cx)))
          .child(this.busy ? "Saving" : "Save")))
        .when(isMarkdown(this.file) && Boolean(this.code), el => el.child(this.button("fow-mode", this.source ? "Preview" : "Source", t,
          cx => { this.source = !this.source; cx.notify(); }))))
      .child(this.body(t));
  }

  close() {
    this.closed = true;
    this.code?.release(); this.code = null;
  }
}
