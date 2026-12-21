// A lazy file browser for the focused pane's folder, with bounded previews you can edit and save (local files).
import { View, div, svg, image } from "gpui-kit";
import { fileAppearance, folderAppearance, gitStatus, statusColor } from "./appearance.js";
import { v_flex, h_flex, Editor, EditorState } from "gpui-base";
import { spaces, panes, focused, exec, readTextFile, writeTextFile, watchFolder, theme, settings, window } from "herdr";

function location() {
  const space = spaces().find(s => s.active), f = focused();
  const pane = f?.pane ? panes().find(p => p.pane === f.pane) : null;
  const on = f?.pane === null ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null) : space?.machine ?? null;
  return { cwd: pane?.cwd || f?.cwd || space?.folder, on };
}
const key = () => JSON.stringify(location());
// Extension (or file name) to the grammar the editor ships; C-like and markup languages borrow the nearest one.
const LANG = {
  js: "javascript", mjs: "javascript", cjs: "javascript", jsx: "javascript", ts: "javascript", tsx: "javascript", mts: "javascript", cts: "javascript",
  py: "python", pyi: "python", rs: "rust", rb: "ruby", rake: "ruby", gemspec: "ruby", go: "go", php: "php", lua: "lua", scala: "scala", sc: "scala",
  java: "java", kt: "java", kts: "java", swift: "java", cs: "java", dart: "java", groovy: "java", gradle: "java",
  c: "c", h: "c", cpp: "cpp", cc: "cpp", cxx: "cpp", hpp: "cpp", hh: "cpp", hxx: "cpp",
  sh: "bash", bash: "bash", zsh: "bash", fish: "bash", ksh: "bash", env: "bash", dockerfile: "bash",
  json: "json", jsonc: "json", json5: "json", yml: "yaml", yaml: "yaml", toml: "yaml", ini: "yaml", cfg: "yaml", conf: "yaml", properties: "yaml",
  html: "html", htm: "html", xhtml: "html", xml: "html", svg: "html", plist: "html", xsd: "html", vue: "html", svelte: "html",
  css: "css", scss: "css", less: "css", sql: "sql", md: "markdown", markdown: "markdown", mdx: "markdown",
  mk: "make", makefile: "make", diff: "diff", patch: "diff",
};
const NAMES = new Set([".zshrc", ".zshenv", ".zprofile", ".zlogin", ".zlogout", ".bashrc", ".bash_profile", ".bash_aliases", ".bash_logout", ".profile", ".envrc", ".kshrc"]);
const SETTINGS = new Set([".gitconfig", ".npmrc", ".editorconfig", ".gitattributes", ".gitmodules", ".condarc", ".yarnrc"]);
const language = path => {
  const name = path.split("/").pop().toLowerCase();
  if (NAMES.has(name) || /^\.env(\..+)?$/.test(name)) return "bash";
  if (SETTINGS.has(name)) return "yaml";
  const ext = name.includes(".") ? name.split(".").pop() : name;
  return LANG[ext] ?? LANG[name] ?? "text";
};
const PER_FOLDER = 500, TOTAL = 5000;

async function directory(path, on) {
  if (!on && window()?.platform === "windows") {
    const r = await exec("powershell", ["-NoProfile", "-Command", "& { param($p) @(Get-ChildItem -LiteralPath $p -Force -ErrorAction Stop | Where-Object Name -ne '.git' | Select-Object -First 501 | ForEach-Object { @{ name=$_.Name; dir=($_.PSIsContainer -and -not ($_.Attributes -band [IO.FileAttributes]::ReparsePoint)) } }) | ConvertTo-Json -Compress }", path]);
    if (r.code !== 0) throw new Error(r.stderr || "Cannot list this folder");
    const result = JSON.parse(r.stdout || "[]");
    return Array.isArray(result) ? result : [result];
  }
  const script = 'n=0; for p in "$1"/* "$1"/.[!.]* "$1"/..?*; do [ -e "$p" ] || [ -L "$p" ] || continue; name=${p##*/}; [ "$name" = .git ] && continue; if [ -d "$p" ] && [ ! -L "$p" ]; then kind=d; else kind=f; fi; printf "%s\\0%s\\0" "$kind" "$name"; n=$((n+1)); [ "$n" -gt 500 ] && break; done; test -d "$1"';
  const r = await exec("sh", ["-c", script, "files", path], { on });
  if (r.code !== 0) throw new Error(r.stderr || "Cannot list this folder");
  const fields = r.stdout.split("\0"), out = [];
  for (let i = 0; i + 1 < fields.length; i += 2) out.push({ name: fields[i + 1], dir: fields[i] === "d" });
  return out;
}

export default class Files extends View {
  init(_props, cx) {
    this.entries = new Map(); this.folders = new Set(); this.pending = new Set(); this.marks = {};
    this.refresh(cx);
    cx.timer.every(10000, cx => this.refresh(cx));
  }

  watch(root, cx) {
    if (this.on || this.watched === root) return;
    this.watched = root;
    cx.spawn(async cx => {
      try { while (this.watched === root) { await watchFolder(root); if (this.watched === root) this.refresh(cx); } }
      catch { if (this.watched === root) this.watched = null; }
    });
  }

  async loadFolder(path, context) {
    const on = this.on, root = this.root;
    const entries = await directory(path ? `${root}/${path}` : root, on);
    if (key() !== context || (path && !this.folders.has(path))) return;
    const used = [...this.entries.entries()].filter(([p]) => p !== path).reduce((n, [, e]) => n + e.length, 0);
    this.entries.set(path, entries.slice(0, Math.max(0, Math.min(PER_FOLDER, TOTAL - used))).sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name)));
    if (entries.length > PER_FOLDER || used + entries.length > TOTAL) this.limited = true;
  }

  refresh(cx) {
    if (this.loading) return;
    const { cwd, on } = location(), context = key();
    if (context !== this.context) {
      this.context = context; this.root = cwd; this.on = on; this.entries = new Map(); this.folders = new Set();
      this.pending = new Set(); this.marks = {}; this.show(null); this.watched = null; this.error = null; this.limited = false;
    }
    if (!cwd) return;
    this.loading = true;
    this.limited = false;
    cx.spawn(async cx => {
      try {
        for (const path of ["", ...this.folders]) await this.loadFolder(path, context);
        const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd, on }).catch(() => null);
        const marks = {};
        if (top?.code === 0) {
          // Writes nothing under .git (index lock, fsmonitor cookie): the folder watch would refresh again.
          const status = await exec("git", ["--no-optional-locks", "-c", "core.fsmonitor=false", "status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=normal"], { cwd, on }).catch(() => null);
          if (status?.code === 0) for (const entry of status.stdout.split("\0").filter(Boolean).slice(0, TOTAL)) {
            const xy = entry.slice(0, 2);
            marks[`${top.stdout.trim()}/${entry.slice(3)}`] = gitStatus(xy);
          }
        }
        if (key() !== context) return;
        this.marks = marks; this.error = null; this.watch(cwd, cx);
      } catch (e) { if (key() === context) this.error = String(e); }
      finally { this.loading = false; cx.notify(); }
    });
  }

  toggle(path, cx) {
    if (this.folders.has(path)) {
      for (const folder of [...this.folders]) if (folder === path || folder.startsWith(path + "/")) {
        this.folders.delete(folder);
        this.entries.delete(folder);
      }
    } else {
      this.folders.add(path);
      if (!this.entries.has(path) && !this.pending.has(path)) {
        const context = this.context;
        this.pending.add(path);
        cx.spawn(async cx => {
          try { await this.loadFolder(path, context); }
          catch (e) { if (key() === context) this.error = String(e); }
          finally { this.pending.delete(path); cx.notify(); }
        });
      }
    }
    cx.notify();
  }

  show(path, cx) {
    this.code?.release(); this.code = null; this.file = path; this.fileError = null;
    this.saved = null; this.dirty = false; this.saveError = null; this.confirmDiscard = false;
    if (!path || !cx) return;
    const context = this.context, root = this.root, on = this.on;
    cx.spawn(async cx => {
      try {
        const text = await readTextFile(`${root}/${path}`, { on });
        if (this.file !== path || key() !== context) return;
        if (text === null) { this.fileError = "This file is no longer available"; return; }
        if (text.includes("\0")) { this.fileError = "Binary file · no text preview"; return; }
        const t = theme();
        const truncated = text.length > 400000;
        this.editable = !on && !truncated;
        this.saved = text;
        this.code = EditorState.new({ language: language(path), readonly: !this.editable,
          value: truncated ? text.slice(0, 400000) + "\n… (file truncated)" : text,
          font_family: settings().font_family, font_size: 12,
          tab_size: 4, hard_tabs: /^\t/m.test(text),
          syntax: { keyword: t.ansi5, string: t.ansi2, comment: t.dim, function: t.ansi4, type: t.ansi3, number: t.ansi1, constant: t.ansi6 } });
        this.code.on("change", (_e, cx) => {
          const dirty = this.code.value() !== this.saved;
          if (dirty !== this.dirty) { this.dirty = dirty; this.confirmDiscard = false; cx.notify(); }
        });
      } catch { if (this.file === path && key() === context) this.fileError = "Cannot preview this file (binary, too large, or unreadable)"; }
      finally { cx.notify(); }
    });
  }

  save(cx) {
    const path = this.file, code = this.code;
    if (!path || !code || !this.editable || !this.dirty || this.saving) return;
    const text = code.value(), expected = this.saved;
    this.saving = true; this.saveError = null; cx.notify();
    cx.spawn(async cx => {
      try {
        await writeTextFile(`${this.root}/${path}`, text, expected);
        if (this.code === code) { this.saved = text; this.dirty = code.value() !== text; }
      } catch (e) { if (this.code === code) this.saveError = String(e?.message ?? e).includes("changed") ? "File changed on disk · not saved" : "Could not save"; }
      finally { this.saving = false; cx.notify(); }
    });
  }

  format(cx) {
    const path = this.file, code = this.code;
    if (!path || !code || !this.editable || this.saving) return;
    this.saving = true; this.saveError = null; cx.notify();
    cx.spawn(async cx => {
      try {
        const dir = `/tmp/herdr-format-${Date.now()}`, tmp = `${dir}/${path.split("/").pop()}`;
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
      finally { this.saving = false; cx.notify(); }
    });
  }

  back(cx) {
    if (this.dirty && !this.confirmDiscard) { this.confirmDiscard = true; cx.notify(); return; }
    this.show(null); cx.notify();
  }

  rows(prefix, depth, out, t) {
    if (out.length >= TOTAL || depth > 40) return out;
    for (const entry of this.entries.get(prefix) ?? []) {
      if (out.length >= TOTAL) break;
      const path = prefix ? `${prefix}/${entry.name}` : entry.name, open = this.folders.has(path), mark = this.marks[`${this.root}/${path}`];
      out.push(h_flex().id(`file-${path}`).h(28).flex_none().pl(8 + depth * 18).pr(8).gap(7).items_center().rounded(0).cursor_pointer().hover(s => s.bg(t.foreground + "14"))
        .on_click((_e, cx) => entry.dir ? this.toggle(path, cx) : this.show(path, cx))
        .drag_paths([`${this.root}/${path}`], { on: this.on })
        .child(entry.dir ? svg(`mods/omarchy-files/chevron-${open ? "down" : "right"}.svg`).size(12).flex_none().text_color(t.dim) : div().w(12).flex_none())
        .child(image(`mods/omarchy-files/icons/${entry.dir ? folderAppearance(entry.name, open) : fileAppearance(entry.name).icon}.svg`).size(16).flex_none())
        .child(div().flex_1().min_w(0).truncate().text_color(statusColor(mark, t)).child(entry.name))
        .when(Boolean(mark), el => el.child(div().text_size(11).text_color(statusColor(mark, t)).child(mark))));
      if (entry.dir && open) this.rows(path, depth + 1, out, t);
    }
    return out;
  }

  render(cx) {
    if (key() !== this.context) this.refresh(cx);
    const t = theme();
    return v_flex().id("files").size_full().min_h(0).on_key_down((e, cx) => { if (e.keystroke === "cmd-s" || e.keystroke === "ctrl-s") this.save(cx); }).rounded(0).overflow_hidden().bg(t.background).text_color(t.foreground).text_size(13)
      .child(h_flex().h(42).flex_none().px(14).gap(8).items_center().border_b(1).border_color(t.border)
        .when(Boolean(this.file), el => el.child(div().id("files-back").w(20).cursor_pointer().text_color(t.muted).on_click((_e, cx) => this.back(cx)).child("←")))
        .child(div().text_size(11).text_color(t.muted).child("FILES"))
        .child(div().flex_1().min_w(0).truncate().text_right().text_size(12).text_color(this.saveError || this.confirmDiscard ? t.blocked : t.dim)
          .child(this.confirmDiscard ? "Unsaved · click ← again to discard" : this.saveError ?? ((this.dirty ? "● " : "") + (this.file ?? this.root?.split(/[\\/]/).pop() ?? ""))))
        .when(Boolean(this.file) && this.editable, el => el.child(div().id("files-format").px(8).h(24).flex_none().flex().items_center().text_size(11)
          .border(1).border_color(t.border).text_color(t.dim).cursor_pointer().on_click((_e, cx) => this.format(cx)).child("FORMAT")))
        .when(Boolean(this.file) && this.editable, el => el.child(div().id("files-save").px(8).h(24).flex_none().flex().items_center().text_size(11)
          .border(1).border_color(this.dirty ? t.accent : t.border).text_color(this.dirty ? t.accent : t.dim)
          .when(Boolean(this.dirty), el => el.cursor_pointer().on_click((_e, cx) => this.save(cx))).child(this.saving ? "SAVING" : "SAVE"))))
      .when(!this.file, el => el.child(v_flex().id("files-tree").flex_1().min_h(0).overflow_y_scrollbar().p(6).children(this.rows("", 0, [], t))
        .when(Boolean(this.error) || !this.entries.get("")?.length, el => el.child(div().p(8).text_size(12).text_color(t.dim).child(this.error || (this.loading ? "Loading files…" : this.root ? "No files" : "No folder"))))
        .when(this.limited, el => el.child(div().p(8).text_size(11).text_color(t.dim).child("File list limited to 500 entries per folder and 5,000 total")))))
      .when(Boolean(this.file), el => el.child(this.code ? Editor.new(this.code).flex_1().min_h(0) : div().p(12).text_color(t.dim).child(this.fileError || "Loading file…")));
  }
}
