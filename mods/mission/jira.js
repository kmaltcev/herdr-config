// One Jira ticket as a dialog (the list is jira-list.js). Reading is free; moving a ticket or commenting asks first.
import { div } from "gpui-kit";
import { Input, InputState, TextView, TextareaState, Textarea, h_flex, v_flex } from "gpui-base";
import { agents, checking, closeOverlay, openOverlay, props, spaces, theme } from "herdr";
import { JIRA, describe, issueOf, rev, store } from "./store.js";
import { JIRA_COLOR, age, button, openUrl, pill, prChip, spinner, tint } from "./ui.js";
import { goAgent, openTicket } from "./open.js";
import { twgJson } from "./data.js";
import { markdown } from "./adf.js";

const category = (i) => i?.status?.statusCategory?.key ?? "new";
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").split("-").filter(Boolean).slice(0, 7).join("-");
export const agentsOn = (key) => agents().map((a) => [a, describe(a)]).filter(([, d]) => d.ticket === key);
export const prOf = (key) => Object.values(store.git).find((g) => g.pr && (g.branch?.toUpperCase().includes(key) || g.pr.title?.toUpperCase().includes(key)))?.pr ?? null;

function status(t, i) {
  const c = JIRA_COLOR(t, category(i));
  return h_flex().h(20).px(7).flex_none().items_center().rounded(5).bg(tint(c)).text_color(c).text_size(11.5).child(i.status?.name ?? "?");
}

export class Ticket {
  init(given, cx) {
    this.key = given?.key;
    this.issue = null;
    this.moves = [];
    this.confirm = null;
    this.branch = InputState.new({ placeholder: "Branch" });
    this.comment = TextareaState.new({ placeholder: "Write a comment" });
    this.repo = null;
    this.handle = cx.focus_handle();
    if (checking() || !this.key) return;
    this.handle.focus();
    this.load(cx);
  }

  load(cx) {
    cx.spawn(async (cx) => {
      try {
        const [got, moves] = await Promise.all([
          twgJson(["jira", "workitem", "get", this.key, "--comments"]),
          twgJson(["jira", "workitem", "transitions", "query", "--id", this.key]).catch(() => null),
        ]);
        this.issue = got[0]; this.error = null; this.moves = moves?.transitions ?? [];
        this.body = markdown(this.issue.description) || "*No description*";
        if (!this.branch.value()) this.branch.set_value(`feat/${this.key}-${slug(this.issue.summary)}`);
      } catch (e) { this.error = String(e?.message ?? e); }
      cx.notify();
    });
  }

  // A write to Jira, after the person confirmed it here.
  write(args, cx) {
    this.busy = true; this.confirm = null; cx.notify();
    cx.spawn(async (cx) => {
      try { await twgJson(["jira", "workitem", ...args]); if (args[0] === "comment") this.comment.set_value(""); this.load(cx); store.ask?.jira(cx); }
      catch (e) { this.error = String(e?.message ?? e); }
      this.busy = false; cx.notify();
    });
  }

  repos() {
    const out = new Map();
    for (const g of Object.values(store.git)) if (g.main) out.set(g.main, g.repo);
    for (const s of spaces()) if (!s.machine && store.git[s.folder]?.main) out.set(store.git[s.folder].main, store.git[s.folder].repo);
    return [...out].sort((a, b) => a[1].localeCompare(b[1]));
  }

  start() {
    const i = this.issue, branch = this.branch.value().trim();
    if (!this.repo || !branch) return;
    const prompt = `Work on Jira ticket ${this.key}: ${i.summary}\n${JIRA}/browse/${this.key}\n\n${markdown(i.description).slice(0, 6000)}\n\nRead the code first and tell me your plan before changing anything.`;
    closeOverlay(props().overlay);
    openOverlay({ mod: "my-worktree", kind: "dialog", width: 460, height: 350, props: { folder: this.repo, branch, tab: this.key, argv: ["copilot", "-i", prompt] } });
  }

  render() {
    const t = theme(), i = this.issue ?? issueOf(this.key), label = (s) => div().text_size(12).font_semibold().text_color(t.muted).child(s);
    rev();
    const field = (el) => el.px(10).rounded(7).border_1().border_color(t.input).bg(t.surface).text_size(12.5);
    const on = agentsOn(this.key), repos = this.repos(), comments = this.issue?.comments ?? [];
    return v_flex().id("ticket").track_focus(this.handle).size_full().min_h(0).bg(t.popover).rounded(10).text_color(t.foreground).text_size(13)
      .child(v_flex().flex_none().p(18).gap(10).border_b(1).border_color(t.border)
        .child(h_flex().gap(10).items_center().text_size(12).child(div().text_color(t.dim).child(this.key ?? "")).children(i ? [status(t, i), div().text_color(t.dim).child([i.issuetype?.name, i.priority?.name].filter(Boolean).join(" · "))] : [])
          .children(on.map(([a]) => h_flex().id(`ta-${a.address}`).cursor_pointer().tooltip("Go to its agent").on_click(() => goAgent(a.address, props().overlay)).child(pill(t, a.status, { small: true }))))
          .children([prChip(t, "t-pr", prOf(this.key))].filter(Boolean)).child(div().flex_1())
          .child(button(t, "t-copy", "Copy link", (cx) => cx.write_to_clipboard(`${JIRA}/browse/${this.key}`))).child(button(t, "t-web", "Open in Jira", () => openUrl(`${JIRA}/browse/${this.key}`))))
        .child(div().text_size(17).font_semibold().child(i?.summary ?? "Loading…")))
      .child(div().id("ticket-scroll").flex_1().min_h(0).overflow_y_scrollbar().p(18).child(v_flex().gap(18)
        .when(Boolean(this.error), (el) => el.child(div().p(10).rounded(8).bg(tint(t.ansi1)).text_color(t.ansi1).text_size(12).child(this.error)))
        .when(Boolean(this.issue), (el) => el
          .child(v_flex().gap(8).p(12).rounded(9).border_1().border_color(t.border).bg(t.surface).child(label("Start work"))
            .child(h_flex().gap(6).flex_wrap().children(repos.map(([dir, name]) => button(t, `repo-${dir}`, name, (cx) => { this.repo = dir; cx.notify(); }, { primary: this.repo === dir, tip: dir }))))
            .child(h_flex().gap(8).items_center().child(field(Input.new(this.branch).flex_1().h(30)))
              .child(button(t, "t-start", "Create worktree and agent", () => this.start(), { primary: true, disabled: !this.repo, tip: this.repo ? "A new branch and folder, with Copilot briefed on this ticket" : "Pick a repository first" }))))
          .child(TextView.markdown("ticket-body", this.body).selectable(true))
          .when(this.moves.length > 0, (x) => x.child(v_flex().gap(8).child(label("Move to"))
            .child(this.confirm ? h_flex().gap(8).items_center().child(div().flex_1().child(`Move ${this.key} to ${this.confirm.toName}?`)).child(button(t, "mv-no", "Cancel", (cx) => { this.confirm = null; cx.notify(); }))
              .child(button(t, "mv-yes", "Move", (cx) => this.write(["transition", "--id", this.key, "--transition-id", String(this.confirm.id)], cx), { primary: true }))
              : h_flex().gap(6).flex_wrap().children(this.moves.map((m) => button(t, `mv-${m.id}`, m.toName ?? m.name, (cx) => { this.confirm = { ...m, toName: m.toName ?? m.name }; cx.notify(); }, { disabled: this.busy }))))))
          .child(v_flex().gap(10).child(label(comments.length ? `Comments ${comments.length}` : "Comments")).children(comments.map((c) => v_flex().gap(4).p(12).rounded(9).bg(t.surface)
            .child(h_flex().gap(8).text_size(11.5).child(div().font_semibold().child(c.author?.displayName ?? "?")).child(div().text_color(t.dim).child(`${age(Date.parse(c.created))} ago`))).child(TextView.markdown(`c-${c.id}`, markdown(c.body)).selectable(true))))
            .child(field(Textarea.new(this.comment).h(70).py(8)))
            .child(h_flex().justify_end().child(button(t, "c-send", this.busy ? "Sending…" : "Comment in Jira", (cx) => { const text = this.comment.value().trim(); if (text) this.write(["comment", "create", "--issue-id", this.key, "--body", text, "--body-format", "plain"], cx); }, { disabled: Boolean(this.busy) }))))) ));
  }
}
