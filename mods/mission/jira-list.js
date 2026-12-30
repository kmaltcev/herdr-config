// Jira tickets, as in mods/jira: filters, states, search and sorting, epics over the rest. Here a row opens the ticket
// dialog (jira.js) and shows its agents and PR. Reading only.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { checking, theme, exec, settings } from "herdr";
import { JIRA, rev } from "./store.js";
import { JIRA_COLOR, openUrl, pill, prChip, spinner, tint } from "./ui.js";
import { goAgent, openTicket } from "./open.js";
import { twgJson } from "./data.js";
import { agentsOn, prOf } from "./jira.js";

const SYNC = 120000;
const LIMIT = 100;
const FIELDS = "summary,status,priority,issuetype,updated,assignee,project";

const VIEWS = [
  ["mine", "Assigned to me", "assignee = currentUser()"],
  ["reported", "Created by me", "reporter = currentUser()"],
  ["sprint", "My sprint", "assignee = currentUser() AND sprint in openSprints()"],
  ["watching", "Watching", "watcher = currentUser()"],
  ["recent", "Updated recently", "updated >= -14d"],
];
const STATES = [
  ["open", "Not done", "statusCategory != Done"],
  ["todo", "To do", 'statusCategory = "To Do"'],
  ["doing", "In progress", 'statusCategory = "In Progress"'],
  ["done", "Done", "statusCategory = Done"],
  ["all", "All", ""],
];

const quote = (s) => `"${String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

function updated(iso) {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) { const m = Math.round(s / 60); return `${m} minute${m === 1 ? "" : "s"} ago`; }
  if (s < 86400) { const h = Math.round(s / 3600); return `${h} hour${h === 1 ? "" : "s"} ago`; }
  const d = Math.floor(s / 86400);
  if (d === 1) return "yesterday";
  if (d < 30) return `${d} days ago`;
  const m = Math.floor(d / 30);
  return m < 12 ? `${m} month${m === 1 ? "" : "s"} ago` : `${Math.floor(m / 12)}y ago`;
}

// The search box: an issue key, raw JQL, or plain words.
function searchJql(q) {
  if (/^[A-Z][A-Z0-9]+-\d+$/i.test(q)) return `key = ${q.toUpperCase()}`;
  if (/(=|~|!=|\bAND\b|\bOR\b|\bIN\b|\bORDER BY\b)/i.test(q)) return q;
  return `text ~ ${quote(q)}`;
}

const PANES = [
  ["epics", "Epics", "issuetype = Epic"],
  ["stories", "Stories", "issuetype != Epic"],
];

// Epics are rarely put in a sprint themselves: these are the parents of the sprint's tickets.
async function parentKeys(jql) {
  const data = await twgJson(["jira", "workitem", "query", "--jql", jql, "--fields", "parent", "-n", String(LIMIT)]);
  return [...new Set((data?.issues ?? []).map((i) => i.parent?.key).filter(Boolean))];
}

export class Jira {
  init(_props, cx) {
    const kept = JSON.parse(localStorage.getItem("jira") ?? "{}");
    this.view = VIEWS.some((v) => v[0] === kept.view) ? kept.view : "mine";
    this.state = STATES.some((s) => s[0] === kept.state) ? kept.state : "open";
    this.query = "";
    this.split = 0.5;
    this.drag = null;
    this.sorts = { epics: { by: "status", dir: "DESC" }, stories: { by: "status", dir: "DESC" } };
    this.results = {}; this.loading = {}; this.errors = {}; this.site = JIRA;
    this.input = InputState.new({ placeholder: "Search text, issue key (ABC-123) or JQL" });
    this.input.on("submit", (_e, cx) => { this.query = this.input.value().trim(); this.loadAll(cx, true); });
    if (checking()) return;
    this.loadAll(cx, true);
    cx.timer.every(SYNC, (cx) => this.loadAll(cx));
  }

  keep() { localStorage.setItem("jira", JSON.stringify({ view: this.view, state: this.state })); }

  jql(pane) {
    const state = STATES.find((s) => s[0] === this.state)[2];
    const base = this.query ? `(${searchJql(this.query)})` : VIEWS.find((v) => v[0] === this.view)[2];
    const type = PANES.find((p) => p[0] === pane)[2];
    const sort = this.sorts[pane];
    const order = /\bORDER BY\b/i.test(base) ? "" : ` ORDER BY ${sort.by} ${sort.dir}, key DESC`;
    return `${[base, type, state].filter(Boolean).join(" AND ")}${order}`;
  }

  loadAll(cx, force = false) { for (const [pane] of PANES) this.load(pane, cx, force); }

  load(pane, cx, force = false) {
    const jql = this.jql(pane), held = this.results[jql];
    if (!force && held && Date.now() - held.at < 60000) return;
    if (this.loading[pane]?.jql === jql && Date.now() - this.loading[pane].at < 60000) return;
    const loading = (this.loading[pane] = { jql, at: Date.now() });
    this.errors[pane] = null;
    cx.notify();
    const sprint = pane === "epics" && !this.query && this.view === "sprint" ? VIEWS.find((v) => v[0] === "sprint")[2] : null;
    cx.spawn(async (cx) => {
      try {
        const parents = sprint ? await parentKeys(sprint) : [];
        const asked = parents.length ? jql.replace(sprint, `((${sprint}) OR key in (${parents.join(", ")}))`) : jql;
        const r = await exec("twg", ["jira", "workitem", "query", "--mode", "agent", "-o", "json", "--output-summary", "none",
          "--jql", asked, "--fields", FIELDS, "-n", String(LIMIT)], { timeout: 60000 });
        if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim().slice(0, 400) || "twg failed (is it logged in? run: twg auth login)");
        const issues = JSON.parse(r.stdout)?.data?.issues ?? [];
        const origin = issues.find((i) => i.url)?.url?.match(/^https?:\/\/[^/]+/)?.[0];
        if (origin) this.site = origin;
        this.results[jql] = { at: Date.now(), issues };
      } catch (e) { if (this.jql(pane) === jql) this.errors[pane] = String(e?.message ?? e); }
      finally { if (this.loading[pane] === loading) this.loading[pane] = null; cx.notify(); }
    });
  }

  sortBy(pane, by, cx) {
    const cur = this.sorts[pane];
    this.sorts[pane] = { by, dir: cur.by === by ? (cur.dir === "ASC" ? "DESC" : "ASC") : by === "updated" || by === "priority" ? "DESC" : "ASC" };
    this.load(pane, cx);
  }

  btn(id, t, child, onClick, { square = false } = {}) {
    return h_flex().id(id).h(32).when(square, (e) => e.w(32).justify_center()).when(!square, (e) => e.px(12)).gap(6).flex_none().items_center()
      .rounded(7).border_1().border_color(t.border).bg(t.background).text_color(t.foreground).text_size(12.5).cursor_pointer()
      .hover((s) => s.bg(t.hover)).on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); }).children(Array.isArray(child) ? child : [child]);
  }

  chip(id, label, on, t, onClick) {
    return div().id(id).h(28).px(11).flex().flex_none().items_center().rounded(7).text_size(12).cursor_pointer()
      .bg(on ? t.foreground : t.raised).text_color(on ? t.background : t.foreground).when(on, (e) => e.font_medium())
      .hover((s) => s.bg(on ? t.foreground : t.hover)).on_click((_e, cx) => onClick(cx)).child(label);
  }

  row(pane, i, t) {
    const cell = (w, child) => h_flex().w(w).flex_none().items_center().child(child);
    const r = h_flex().px(18).gap(12).items_center().border_b(1).border_color(t.border);
    if (!i) {
      const head = (by, label) => {
        const on = this.sorts[pane].by === by;
        return div().id(`sort-${pane}-${by}`).py(4).text_size(11).font_semibold().cursor_pointer().text_color(on ? t.foreground : t.dim)
          .hover((s) => s.text_color(t.foreground)).on_click((_e, cx) => this.sortBy(pane, by, cx))
          .child(on ? `${label} ${this.sorts[pane].dir === "ASC" ? "▲" : "▼"}` : label);
      };
      return r.h(40).bg(t.chrome).child(cell(110, head("key", "KEY"))).child(div().flex_1().child(head("summary", "SUMMARY / CONTEXT")))
        .child(cell(110, head("priority", "PRIORITY"))).child(cell(150, head("status", "STATUS"))).child(cell(130, head("updated", "UPDATED"))).child(cell(28, div()));
    }
    const color = JIRA_COLOR(t, i.status?.statusCategory?.key), on = agentsOn(i.key), pr = prOf(i.key);
    const url = i.url ?? `${this.site}/browse/${i.key}`;
    const copied = this.copied === i.key;
    return r.id(`jira-${pane}-${i.key}`).min_h(52).py(7).bg(t.background).cursor_pointer().hover((s) => s.bg(t.hover))
      .on_click(() => openTicket(i.key))
      .child(cell(110, div().h(26).px(8).flex().items_center().rounded(6).border_1().border_color(t.border).bg(t.raised).text_size(12).child(i.key)))
      .child(v_flex().flex_1().min_w(0).gap(3)
        .child(div().text_size(13).truncate().child(i.summary))
        .child(h_flex().gap(10).items_center().text_size(12).text_color(t.muted).overflow_hidden()
          .child(div().flex_none().child(i.issuetype?.name ?? ""))
          .child(div().flex_none().child(i.project?.name ?? ""))
          .child(div().flex_none().text_color(t.dim).child(i.assignee?.displayName ?? "Unassigned"))
          .children(on.slice(0, 2).map(([a]) => h_flex().id(`jl-a-${a.address}`).tooltip("Go to its agent").on_click((_e, cx) => { cx.stop_propagation(); goAgent(a.address); }).child(pill(t, a.status, { small: true }))))
          .children([prChip(t, `jl-pr-${i.key}`, pr)].filter(Boolean))))
      .child(cell(110, div().text_size(12).text_color(t.muted).child(i.priority?.name ?? "–")))
      .child(cell(150, div().h(26).px(8).flex().items_center().rounded(5).bg(tint(color))
        .text_size(12).text_color(color).truncate().child(i.status?.name ?? "")))
      .child(cell(130, div().text_size(12).text_color(t.muted).child(updated(i.updated))))
      .child(cell(28, div().id(`jira-copy-${pane}-${i.key}`).size(28).flex().items_center().justify_center().rounded(6).cursor_pointer()
        .text_color(copied ? t.done : t.muted).hover((s) => s.bg(t.raised).text_color(copied ? t.done : t.foreground))
        .tooltip(copied ? "Copied" : "Copy link")
        .on_click((_e, cx) => { cx.stop_propagation(); this.copy(i.key, url, cx); })
        .child(svg(`mods/mission/icons/${copied ? "check" : "link"}.svg`).size(14))));
  }

  // Copies a ticket's link; its button shows a check for a moment.
  copy(key, url, cx) {
    cx.write_to_clipboard(url);
    this.copied = key;
    cx.notify();
    cx.timer.after(1500, (cx) => { if (this.copied === key) { this.copied = null; cx.notify(); } });
  }

  pane(pane, title, t, h) {
    const jql = this.jql(pane), items = this.results[jql]?.issues ?? [], loading = Boolean(this.loading[pane]);
    return v_flex().when(h != null, (e) => e.h(h).flex_none()).when(h == null, (e) => e.flex_1()).min_h(0).rounded(8).border_1().border_color(t.border).bg(t.chrome).overflow_hidden()
      .child(h_flex().px(18).h(44).flex_none().gap(8).items_center()
        .child(div().text_size(14).font_semibold().child(title))
        .child(div().text_size(12).text_color(t.dim).child(loading && !items.length ? "" : items.length >= LIMIT ? `${LIMIT}+` : String(items.length)))
        .child(div().flex_1())
        .when(loading, (e) => e.child(spinner(14, t.working))))
      .when(Boolean(this.errors[pane]), (e) => e.child(div().px(18).pb(8).text_size(12).text_color(t.ansi1).child(this.errors[pane])))
      .child(this.row(pane, null, t))
      .child(v_flex().id(`jira-list-${pane}-${jql}`).flex_1().min_h(0).overflow_y_scrollbar()
        .children(items.map((i) => this.row(pane, i, t)))
        .when(!items.length, (e) => e.child(div().py(24).text_center().text_size(12).text_color(t.dim).child(loading ? "Loading…" : `No ${title.toLowerCase()} match`)))
        .when(items.length >= LIMIT, (e) => e.child(div().py(12).text_center().text_size(12).text_color(t.dim).child(`Showing the first ${LIMIT}. Refine the search or open in browser for more.`))));
  }

  render(cx) {
    rev();
    const t = theme(), busy = Object.values(this.loading).some(Boolean);
    const spin = spinner(14, t.working);
    const zoom = settings().zoom ?? 1, MIN = 120;
    return v_flex().id("jira").size_full().min_h(0).bg(t.background)
      .text_color(t.foreground).text_size(12.5).p(14).gap(10)
      .on_window_mouse_move((e, cx) => {
        if (!this.drag) return;
        if (e.pressed_button !== "left") { this.drag = null; cx.notify(); return; }
        const room = Math.max(1, (this.bodyH ?? 800) - 10);
        this.split = Math.max(MIN / room, Math.min(1 - MIN / room, this.drag.from + (e.position.y - this.drag.y) / zoom / room));
        cx.notify();
      })
      .on_window_mouse_up("left", (_e, cx) => { if (this.drag) { this.drag = null; cx.notify(); } })
      .child(h_flex().gap(6).items_center().flex_wrap()
        .children(VIEWS.map(([id, label]) => this.chip(`view-${id}`, label, !this.query && this.view === id, t, (cx) => { this.view = id; this.query = ""; this.input.set_value(""); this.keep(); this.loadAll(cx); })))
        .child(div().w(1).h(18).mx(6).bg(t.border))
        .children(STATES.map(([id, label]) => this.chip(`state-${id}`, label, this.state === id, t, (cx) => { this.state = id; this.keep(); this.loadAll(cx); }))))
      .child(h_flex().gap(8).items_center()
        .child(div().h(32).flex_1().min_w(0).px(10).flex().items_center().rounded(7).border_1().border_color(t.border).bg(t.chrome)
          .child(div().flex_1().min_w(0).child(Input.new(this.input).h_full().text_size(12.5).text_color(t.foreground))))
        .child(this.btn("jira-refresh", t, busy ? spin : div().child("↻"), (cx) => this.loadAll(cx, true), { square: true }))
        .child(this.btn("jira-web", t, div().child("Open in browser ↗"), () => openUrl(this.query ? `${this.site}/issues/?jql=${encodeURIComponent(this.jql("stories").replace(/ AND issuetype != Epic/, ""))}` : `${this.site}/jira/your-work`))))
      .child(v_flex().id("jira-panes").flex_1().min_h(0)
        .on_size_change((size) => { const h = size.height / zoom; if (Math.abs(h - (this.bodyH ?? 0)) > 0.5) { this.bodyH = h; cx.notify(); } })
        .child(this.pane("epics", "Epics", t, this.bodyH ? Math.round(Math.max(MIN, Math.min(this.bodyH - MIN - 10, (this.bodyH - 10) * this.split))) : null))
        .child(div().id("jira-split").h(10).flex_none().flex().items_center().cursor_row_resize()
          .on_mouse_down("left", (e, cx) => {
            cx.stop_propagation();
            if (e.click_count > 1) { this.split = 0.5; cx.notify(); return; }
            this.drag = { y: e.position.y, from: this.split };
          })
          .child(div().w_full().h(2).rounded(1).bg(this.drag ? t.accent : t.border)))
        .child(this.pane("stories", "Stories", t, null)));
  }
}
