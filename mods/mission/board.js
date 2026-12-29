// Mission: every agent as a card, the ones waiting for a person first.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, panes, run, settings, spaces, theme } from "herdr";
import { describe, issueOf, rev, store } from "./store.js";
import { STATUS, age, bar, button, cleanTitle, loadColor, pill, prChip, statusColor, ticketChip } from "./ui.js";
import { goAgent, openTicket, revive } from "./open.js";

const SECTIONS = [["blocked", "Needs you"], ["done", "Done"], ["working", "Working"], ["idle", "Idle"]];
const PAD = 14, GAP = 12, CARD = 330; // a card's least width

export class Board {
  init() { this.width = 1000; }

  // Every card has the same rows at the same heights, so neighbours line up whatever they know.
  card(t, a) {
    const p = panes().find((x) => x.terminal === a.address), d = describe(a, p?.cwd), space = spaces().find((s) => s.id === a.space);
    const asks = a.status === "blocked" ? d.ask : null, name = d.name || cleanTitle(a.title) || a.program?.name || a.app;
    const chips = [ticketChip(t, `b-t-${a.address}`, d.ticket, issueOf(d.ticket), () => openTicket(d.ticket)), prChip(t, `b-pr-${a.address}`, d.pr)].filter(Boolean);
    const [text, color] = asks ? [asks.what || asks.command || asks.kind || "Waiting for your answer", t.ansi3]
      : a.status === "working" && d.doing ? [d.doing, t.ansi4] : [d.task && d.task !== name ? d.task : "", t.muted];
    return v_flex().id(`card-${a.address}`).size_full().p(12).gap(8).rounded(8).border_1().border_color(a.status === "blocked" ? statusColor(t, "blocked") : t.border).bg(t.surface).cursor_pointer()
      .hover((s) => s.bg(t.raised)).on_click(() => goAgent(a.address))
      .child(h_flex().h(18).gap(8).items_center().child(div().flex_1().min_w(0).truncate().text_size(12.5).font_semibold().child(name))
        .child(div().flex_none().text_size(11).text_color(t.dim).child(age(a.since))))
      .child(h_flex().h(18).gap(8).items_center().text_size(11).text_color(t.dim).child(pill(t, a.status, { small: true }))
        .child(div().flex_1().min_w(0).truncate().child([space?.name, d.branch].filter(Boolean).join(" · "))).children(chips))
      .child(div().h(2 * 16).line_height("16px").overflow_hidden().text_size(11.5).text_color(color).child(text))
      .child(h_flex().h(24).gap(10).items_center().text_size(11).text_color(t.dim)
        .child(h_flex().w(108).flex_none().gap(7).items_center().when(d.ctx != null, (el) => el.child("ctx").child(bar(t, d.ctx, loadColor(t, d.ctx), 4)).child(`${d.ctx}%`)))
        .child(div().flex_1().min_w(0).truncate().child([d.model, d.credits != null ? `${Math.round(d.credits * 10) / 10} cr` : ""].filter(Boolean).join(" · ")))
        .child(button(t, `peek-${a.address}`, "Peek", () => run("terminal.peek", { terminal: a.address }), { tip: "Look at its terminal without leaving this tab", small: true })));
  }

  grid(list, draw) {
    const cols = Math.max(1, Math.floor((this.width - 2 * PAD + GAP) / (CARD + GAP))), wide = Math.floor((this.width - 2 * PAD - (cols - 1) * GAP) / cols), rows = [];
    for (let i = 0; i < list.length; i += cols) rows.push(list.slice(i, i + cols));
    return v_flex().gap(GAP).children(rows.map((r) => h_flex().gap(GAP).children(r.map((x) => div().w(wide).flex_none().child(draw(x))))));
  }

  render() {
    const t = theme(), all = agents();
    rev();
    const groups = SECTIONS.map(([id, label]) => [id, label, all.filter((a) => (STATUS[a.status] ? a.status : "idle") === id).sort((a, b) => (a.since ?? 0) - (b.since ?? 0))]).filter(([, , list]) => list.length);
    const title = (dot, label, n) => h_flex().h(20).gap(8).items_center().text_size(12).child(div().size(7).flex_none().rounded_full().bg(dot)).child(div().font_semibold().child(label)).child(div().text_color(t.dim).child(String(n)));
    return v_flex().id("board").size_full().min_h(0).bg(t.background).text_color(t.foreground).text_size(12.5)
      .on_size_change((s, cx) => { const w = s.width / settings().zoom; if (Math.abs(w - this.width) > 1) { this.width = w; cx.notify(); } })
      .child(h_flex().h(44).px(PAD).gap(14).flex_none().items_center().border_b(1).border_color(t.border).text_size(12).text_color(t.dim)
        .child(div().flex_1().min_w(0).truncate().child(all.length ? `${all.length} agent${all.length === 1 ? "" : "s"} in ${new Set(all.map((a) => a.space)).size} space${new Set(all.map((a) => a.space)).size === 1 ? "" : "s"}` : "No agents running"))
        .child(button(t, "new-agent", "New agent", () => run("tab.new", { argv: ["copilot"] }), { primary: true })))
      .child(div().id("board-scroll").flex_1().min_h(0).overflow_y_scrollbar().p(PAD)
        .child(v_flex().gap(22).children(groups.map(([id, label, list]) => v_flex().gap(10).child(title(statusColor(t, id), label, list.length)).child(this.grid(list, (a) => this.card(t, a)))))
          .when(store.lost.length > 0, (el) => el.child(v_flex().gap(10).child(title(t.dim, "Lost agents", store.lost.length)).child(this.grid(store.lost, (s) =>
            h_flex().w_full().h(40).px(12).gap(10).items_center().rounded(8).bg(t.surface).border_1().border_color(t.border).child(div().flex_1().min_w(0).truncate().child(s.name || s.cwd))
              .child(div().text_size(11).text_color(t.dim).child(age(s.at))).child(button(t, `b-rev-${s.sid}`, "Revive", () => revive(s), { small: true }))))))));
  }
}
