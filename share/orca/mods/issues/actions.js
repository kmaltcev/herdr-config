import { div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { exec } from "herdr";
import { openUrl } from "./viewer.js";

// GitHub Actions runs of the picked repo, for the Actions tab. Clicking a run opens it on GitHub.
const FIELDS = "databaseId,displayTitle,workflowName,status,conclusion,headBranch,event,createdAt,updatedAt,url";
const LIMIT = 60;
const COLORS = { pass: "#3fb950", fail: "#f85149", pending: "#d29922", skipped: "#8b949e" };
const FILTERS = [["all", "All"], ["failed", "Failed"], ["running", "In progress"]];

function state(run) {
  if (run.status !== "completed") return { glyph: "pending", label: run.status === "queued" ? "Queued" : "In progress", running: true };
  if (run.conclusion === "success") return { glyph: "pass", label: "Success" };
  if (["failure", "timed_out", "startup_failure"].includes(run.conclusion)) return { glyph: "fail", label: run.conclusion === "timed_out" ? "Timed out" : "Failed", failed: true };
  return { glyph: "skipped", label: run.conclusion === "cancelled" ? "Cancelled" : "Skipped" };
}


// Minimal YAML reader for the `on:` block of a workflow: enough to find workflow_dispatch and its inputs.
const scalar = (v) => {
  v = v.replace(/\s+#.*$/, "").trim();
  if (/^\[.*\]$/.test(v)) return v.slice(1, -1).split(",").map((x) => scalar(x)).filter((x) => x !== "");
  if (/^(".*"|'.*')$/.test(v)) return v.slice(1, -1);
  return v;
};

function block(lines, i, indent) {
  if (lines[i].text.startsWith("- ")) {
    const out = [];
    while (i < lines.length && lines[i].indent === indent && lines[i].text.startsWith("- ")) out.push(scalar(lines[i++].text.slice(2)));
    return [out, i];
  }
  const out = {};
  while (i < lines.length && lines[i].indent === indent) {
    const m = lines[i].text.match(/^("[^"]*"|'[^']*'|[^:]+?)\s*:(?:\s+(.*))?$/);
    i++;
    if (!m) continue;
    const key = scalar(m[1]), val = (m[2] ?? "").replace(/\s+#.*$/, "").trim();
    if (/^[|>][+-]?$/.test(val)) { const parts = []; while (i < lines.length && lines[i].indent > indent) parts.push(lines[i++].text); out[key] = parts.join("\n"); }
    else if (val === "" && i < lines.length && lines[i].indent > indent) [out[key], i] = block(lines, i, lines[i].indent);
    else if (val === "" ) out[key] = null;
    else out[key] = scalar(val);
  }
  return [out, i];
}

export function parseDispatch(yaml) {
  const lines = yaml.split("\n").map((l) => l.replace(/\r$/, "")).filter((l) => l.trim() && !l.trim().startsWith("#"))
    .map((l) => ({ indent: l.length - l.trimStart().length, text: l.trim() }));
  const at = lines.findIndex((l) => l.indent === 0 && /^("on"|'on'|on)\s*:/.test(l.text));
  if (at < 0) return { dispatch: false, inputs: [] };
  const inline = lines[at].text.replace(/^("on"|'on'|on)\s*:/, "").trim();
  let on;
  if (inline) on = scalar(inline);
  else {
    let end = at + 1;
    while (end < lines.length && lines[end].indent > 0) end++;
    const sub = lines.slice(at + 1, end);
    on = sub.length ? block(sub, 0, sub[0].indent)[0] : null;
  }
  if (typeof on === "string") return { dispatch: on === "workflow_dispatch", inputs: [] };
  if (Array.isArray(on)) return { dispatch: on.includes("workflow_dispatch"), inputs: [] };
  if (!on || !("workflow_dispatch" in on)) return { dispatch: false, inputs: [] };
  const raw = on.workflow_dispatch?.inputs ?? {};
  const inputs = Object.entries(raw).map(([name, d]) => ({
    name, description: d?.description ?? "", required: d?.required === "true", type: d?.type || (d?.options ? "choice" : "string"),
    default: d?.default ?? "", options: Array.isArray(d?.options) ? d.options : [],
  }));
  return { dispatch: true, inputs };
}

export class Actions {
  constructor(host) {
    this.host = host; this.runs = {}; this.flows = {}; this.loading = null; this.error = null; this.note = null;
    this.filter = "all"; this.selected = null; this.form = false;
    this.branches = {}; this.branch = null; this.picking = false; this.meta = {};
    this.bfilter = InputState.new({ placeholder: "Find a branch" });
  }

  base() { return `${this.host.repo}|${this.host.repoOn ?? ""}`; }
  key() { return `${this.base()}|${this.selected ?? ""}`; }

  gh(args) { return exec("gh", args, { on: this.host.repoOn }); }

  load(cx, force = false) {
    const { repo } = this.host, key = this.key(), base = this.base();
    if (!repo) return;
    if (!this.flows[base] && !this.flowsLoading) {
      this.flowsLoading = true;
      cx.spawn(async (cx) => {
        const r = await this.gh(["workflow", "list", "-R", repo, "--all", "--json", "id,name,path,state"]).catch(() => null);
        if (r?.code === 0) this.flows[base] = JSON.parse(r.stdout).sort((a, b) => a.name.localeCompare(b.name));
        this.flowsLoading = false; cx.notify();
      });
    }
    const held = this.runs[key];
    if (!force && held && Date.now() - held.at < 30000) return;
    if (this.loading?.key === key && Date.now() - this.loading.at < 45000) return;
    const loading = (this.loading = { key, at: Date.now() });
    this.error = null;
    cx.spawn(async (cx) => {
      cx.notify();
      try {
        const args = ["run", "list", "-R", repo, "--limit", String(LIMIT), "--json", FIELDS];
        if (this.selected) args.push("-w", String(this.selected));
        const r = await this.gh(args);
        if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim());
        this.runs[key] = { at: Date.now(), items: JSON.parse(r.stdout) };
      } catch (e) { if (this.key() === key) this.error = String(e?.message ?? e); }
      finally { if (this.loading === loading) this.loading = null; cx.notify(); }
    });
  }

  select(id, cx) { this.selected = id; this.form = false; this.picking = false; this.note = null; this.error = null; this.load(cx); cx.notify(); }

  flow() { return (this.flows[this.base()] ?? []).find((f) => f.id === this.selected); }
  ref() { return this.branch ?? this.branches[this.base()]?.def ?? null; }
  current() { return this.meta[`${this.base()}|${this.selected}|${this.ref()}`]; }

  // Branches and the selected workflow's dispatch inputs, fetched when the form opens or the branch changes.
  prepare(cx) {
    const { repo } = this.host, base = this.base(), flow = this.flow();
    if (!flow) return;
    if (!this.bound) { this.bound = true; this.bfilter.on("change", (_e, cx) => cx.notify()); }
    const go = (ref) => {
      const key = `${base}|${flow.id}|${ref}`;
      if (this.meta[key]) return;
      const m = (this.meta[key] = { loading: true, inputs: [], dispatch: true, ins: {}, vals: {} });
      cx.spawn(async (cx) => {
        const args = ["workflow", "view", String(flow.id), "-R", repo, "--yaml"];
        if (ref) args.push("--ref", ref);
        const r = await this.gh(args).catch(() => null);
        if (r?.code === 0) {
          const d = parseDispatch(r.stdout);
          m.dispatch = d.dispatch; m.inputs = d.inputs;
          for (const i of d.inputs) {
            m.vals[i.name] = String(i.default !== "" ? i.default : i.type === "boolean" ? "false" : i.type === "choice" ? (i.options[0] ?? "") : "");
            if (!["boolean", "choice"].includes(i.type)) m.ins[i.name] = InputState.new({ placeholder: i.type === "number" ? "number" : "value", value: m.vals[i.name] });
          }
        } else m.error = (r?.stderr || "Could not read the workflow file").trim();
        m.loading = false; cx.notify();
      });
    };
    if (!this.branches[base] && !this.branchesLoading) {
      this.branchesLoading = true;
      cx.spawn(async (cx) => {
        const [b, d] = await Promise.all([
          this.gh(["api", "--paginate", `repos/${repo}/branches?per_page=100`, "-q", ".[].name"]).catch(() => null),
          this.gh(["repo", "view", repo, "--json", "defaultBranchRef", "-q", ".defaultBranchRef.name"]).catch(() => null),
        ]);
        const def = d?.code === 0 ? d.stdout.trim() : null;
        const list = b?.code === 0 ? b.stdout.split("\n").filter(Boolean) : [];
        if (def) list.sort((x, y) => (x === def ? -1 : y === def ? 1 : 0));
        this.branches[base] = { list, def };
        this.branchesLoading = false; go(this.ref()); cx.notify();
      });
    } else go(this.ref());
  }

  dispatch(cx) {
    const flow = this.flow(), m = this.current();
    if (!flow || !m) return;
    const args = ["workflow", "run", String(flow.id), "-R", this.host.repo];
    if (this.ref()) args.push("--ref", this.ref());
    for (const i of m.inputs) {
      const v = (m.ins[i.name]?.value() ?? m.vals[i.name] ?? "").trim();
      if (!v && i.required) { this.note = { text: `"${i.name}" is required`, ok: false }; cx.notify(); return; }
      if (v) args.push("-f", `${i.name}=${v}`);
    }
    this.note = { text: `Starting ${flow.name}…`, ok: true }; cx.notify();
    cx.spawn(async (cx) => {
      const r = await this.gh(args).catch((e) => ({ code: 1, stderr: String(e?.message ?? e) }));
      if (r.code === 0) {
        this.form = false; this.note = { text: `${flow.name} dispatched`, ok: true };
        cx.timer.after(3000, (cx) => this.load(cx, true));
      } else this.note = { text: (r.stderr || r.stdout || "Failed to run workflow").trim(), ok: false };
      cx.notify();
    });
  }

  visible() {
    const items = this.runs[this.key()]?.items ?? [];
    return items.filter((r) => this.filter === "all" || (this.filter === "failed" ? state(r).failed : state(r).running));
  }

  side(t) {
    const h = this.host, flows = this.flows[this.base()] ?? [];
    const item = (id, text, on, disabled) => div().id(`flow-${id ?? "all"}`).px(12).py(8).rounded(8).text_size(13).truncate().cursor_pointer()
      .bg(on ? t.raised : t.chrome).when(on, (e) => e.font_medium()).text_color(disabled ? t.dim : t.foreground)
      .hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.select(id, cx)).child(text);
    return v_flex().w(260).flex_none().h_full().border_r(1).border_color(t.border).p(10).gap(2)
      .child(div().px(12).py(8).text_size(11).font_semibold().text_color(t.dim).child("WORKFLOWS"))
      .child(item(null, "All workflows", this.selected === null))
      .child(v_flex().id("flows").flex_1().min_h(0).overflow_y_scrollbar().gap(2)
        .children(flows.map((f) => item(f.id, f.state === "active" ? f.name : `${f.name} (disabled)`, this.selected === f.id, f.state !== "active")))
        .when(!flows.length, (e) => e.child(div().px(12).py(8).text_size(12).text_color(t.dim).child(this.flowsLoading ? "Loading…" : "No workflows"))));
  }

  form_(t) {
    const h = this.host, base = this.base(), br = this.branches[base], m = this.current();
    const label = (name, req, desc) => v_flex().gap(2)
      .child(div().text_size(12).font_semibold().child(req ? `${name} *` : name))
      .when(Boolean(desc), (e) => e.child(div().text_size(11).text_color(t.dim).child(desc)));
    const row = (name, req, desc, control) => h_flex().gap(12).items_start()
      .child(div().w(260).flex_none().child(label(name, req, desc))).child(div().flex_1().min_w(0).child(control));
    const field = (input) => div().h(34).px(10).flex().items_center().rounded(8).border_1().border_color(t.border).bg(t.background)
      .child(div().flex_1().min_w(0).child(Input.new(input).h_full().text_size(13).text_color(t.foreground)));
    const q = this.bfilter.value().toLowerCase();
    const shown = (br?.list ?? []).filter((x) => x.toLowerCase().includes(q));
    const picker = v_flex().gap(6)
      .child(h.btn("branch-pick", t, [div().child(this.ref() ?? "default branch"), h.glyph("updown", 14, t.muted)], (cx) => { this.picking = !this.picking; this.bfilter.set_value(""); cx.notify(); if (this.picking) cx.timer.after(50, () => this.bfilter.focus()); }))
      .when(this.picking, (e) => e.child(v_flex().rounded(8).border_1().border_color(t.border).bg(t.background).overflow_hidden()
        .child(div().h(34).px(10).flex().items_center().border_b(1).border_color(t.border)
          .child(div().flex_1().min_w(0).child(Input.new(this.bfilter).h_full().text_size(13).text_color(t.foreground))))
        .child(v_flex().id("branch-list").max_h(180).overflow_y_scrollbar()
          .children(shown.map((name) => div().id(`br-${name}`).h(32).flex_none().px(12).flex().items_center().text_size(13).cursor_pointer().truncate()
            .bg(name === this.ref() ? t.raised : t.background).hover((st) => st.bg(t.hover))
            .on_click((_e, cx) => { this.branch = name; this.picking = false; this.prepare(cx); cx.notify(); }).child(name)))
          .when(!shown.length, (x) => x.child(div().px(12).py(8).text_size(12).text_color(t.dim).child(br ? "No branches match" : "Loading…"))))));
    const control = (i) => {
      if (i.type === "boolean") return h_flex().gap(6).children(["true", "false"].map((v) =>
        h.chip(`in-${i.name}-${v}`, v, m.vals[i.name] === v, t, (cx) => { m.vals[i.name] = v; cx.notify(); })));
      if (i.type === "choice") return h_flex().gap(6).flex_wrap().children(i.options.map((v) =>
        h.chip(`in-${i.name}-${v}`, v, m.vals[i.name] === v, t, (cx) => { m.vals[i.name] = v; cx.notify(); })));
      return field(m.ins[i.name]);
    };
    const rows = m && m.dispatch ? m.inputs.length : 0;
    const height = Math.min(360, 12 + 50 + (this.picking ? 230 : 0) + (!m || m.loading || m.error || !m.dispatch ? 30 : 0) + rows * 62 + 44 + 10 * (rows + 2));
    return v_flex().id("flow-form").flex_none().h(height).px(18).pb(12).gap(10).overflow_y_scrollbar()
      .child(row("Use workflow from", false, "Branch or tag the run starts on", picker))
      .when(!m || m.loading, (e) => e.child(div().text_size(12).text_color(t.dim).child("Loading inputs…")))
      .when(Boolean(m?.error), (e) => e.child(div().text_size(12).text_color(t.ansi1).child(m.error)))
      .when(Boolean(m) && !m.loading && !m.dispatch, (e) => e.child(div().text_size(12).text_color(t.ansi1).child("This workflow has no workflow_dispatch trigger, so it can't be run manually.")))
      .children(m && m.dispatch ? m.inputs.map((i) => row(i.name, i.required, i.description, control(i))) : [])
      .child(h_flex().justify_end().child(h.btn("flow-run", t, div().child("Run workflow"), (cx) => this.dispatch(cx), { solid: true })));
  }

  row(run, t) {
    const h = this.host, cell = (w, child) => h_flex().w(w).flex_none().items_center().child(child);
    const label = (s) => div().text_size(11).font_semibold().text_color(t.dim).child(s);
    const r = h_flex().px(18).gap(12).items_center().border_b(1).border_color(t.border);
    if (!run) return r.h(40).bg(t.chrome).child(cell(36, div())).child(div().flex_1().child(label("RUN / CONTEXT")))
      .child(cell(120, label("STATUS"))).child(cell(130, label("UPDATED")));
    const s = state(run), color = COLORS[s.glyph];
    return r.id(`run-${run.databaseId}`).min_h(60).py(8).bg(t.background).cursor_pointer().hover((st) => st.bg(t.hover))
      .on_click(() => openUrl(run.url))
      .child(cell(36, s.running ? svg("mods/workspace-chrome/spinner.svg").size(18).text_color(color).spin(900) : h.glyph(s.glyph, 18, color)))
      .child(v_flex().flex_1().min_w(0).gap(3)
        .child(div().text_size(14).truncate().child(run.displayTitle || run.workflowName))
        .child(h_flex().gap(10).items_center().text_size(12).text_color(t.muted).overflow_hidden()
          .child(div().flex_none().child(run.workflowName))
          .child(div().flex_none().child(run.headBranch))
          .child(div().flex_none().text_color(t.dim).child(run.event))))
      .child(cell(120, div().h(26).px(8).flex().items_center().rounded(13).border_1().border_color(color + "99").bg(color + "1a").text_size(12).text_color(color).child(s.label)))
      .child(cell(130, div().text_size(12).text_color(t.muted).child(h.updated(run.updatedAt || run.createdAt))));
  }

  card(t, cx) {
    const h = this.host, items = this.visible();
    this.load(cx);
    const flow = (this.flows[this.base()] ?? []).find((f) => f.id === this.selected);
    const refresh = this.loading ? svg("mods/workspace-chrome/spinner.svg").size(16).text_color(t.working).spin(900) : h.glyph("refresh", 16);
    return h_flex().flex_1().min_h(0).rounded(12).border_1().border_color(t.border).bg(t.chrome).overflow_hidden()
      .child(this.side(t))
      .child(v_flex().flex_1().min_w(0).h_full()
        .child(h_flex().px(18).py(14).gap(8).items_center()
          .child(div().text_size(15).font_semibold().truncate().child(flow ? flow.name : "All workflows"))
          .child(div().flex_1())
          .children(FILTERS.map(([id, text]) => h.chip(`run-filter-${id}`, text, this.filter === id, t, (cx) => { this.filter = id; cx.notify(); })))
          .child(h.btn("runs-refresh", t, refresh, (cx) => this.load(cx, true), { square: true }))
          .when(Boolean(flow) && flow.state === "active", (e) => e.child(h.btn("flow-open", t, [div().child("Run workflow"), h.glyph("chevron", 14, t.muted)], (cx) => { this.form = !this.form; this.picking = false; if (this.form) this.prepare(cx); cx.notify(); }, { solid: true }))))
        .when(this.form && Boolean(flow), (e) => e.child(this.form_(t)))
        .when(Boolean(this.note), (e) => e.child(div().px(18).pb(8).text_size(12).text_color(this.note.ok ? t.muted : t.ansi1).child(this.note.text)))
        .when(Boolean(this.error), (e) => e.child(div().px(18).pb(8).text_size(12).text_color(t.ansi1).child(this.error)))
        .child(this.row(null, t))
        .child(v_flex().id(`runs-${this.key()}-${this.filter}`).flex_1().min_h(0).overflow_y_scrollbar()
          .children(items.map((run) => this.row(run, t)))
          .when(!items.length, (e) => e.child(div().py(40).text_center().text_size(12).text_color(t.dim)
            .child(this.loading ? "Loading…" : "No workflow runs match")))));
  }
}
