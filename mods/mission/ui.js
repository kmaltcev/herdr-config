// Small shared pieces: the status pill, chips, tiles, buttons, ages.
import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { exec, theme } from "herdr";
import { STRONG, HEX } from "./groups.js";

export const tint = (color, alpha = "26") => String(color).slice(0, 7) + alpha;
export const stop = (_e, cx) => cx.stop_propagation();
export const openUrl = (url) => { if (/^https:\/\//.test(url ?? "")) exec("open", [url]).catch(() => {}); };
export const SPINNER = "mods/workspace-chrome/spinner.svg";
export const spinner = (size, color) => svg(SPINNER).size(size).flex_none().text_color(color).spin(900);

export function age(at) {
  if (!at) return "";
  const s = (Date.now() - at) / 1000;
  if (s < 60) return "<1m";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

export const STATUS = {
  blocked: { label: "needs you", rank: 0 },
  done: { label: "done", rank: 1 },
  working: { label: "working", rank: 2 },
  idle: { label: "idle", rank: 3 },
};
export const statusColor = (t, st) => (st === "blocked" ? t.ansi1 : st === "working" ? t.ansi4 : st === "done" ? t.ansi2 : t.dim);

// "◌ working", "● needs you": tinted, as wide as it needs.
export function pill(t, status, { small = false } = {}) {
  const st = STATUS[status] ? status : "idle", c = statusColor(t, st), quiet = st === "idle";
  return h_flex().h(small ? 18 : 20).px(7).gap(6).flex_none().items_center().rounded(5)
    .bg(quiet ? t.raised : tint(c)).text_size(small ? 11 : 11.5).text_color(quiet ? t.muted : c)
    .child(st === "working" ? spinner(10, c) : div().size(7).flex_none().rounded_full().bg(c))
    .child(STATUS[st].label);
}

// A colored rounded tile with the space's letter (or its icon).
export function tile(t, text, color, size = 24) {
  const emoji = !/^[\p{L}\p{N}]/u.test(text ?? "");
  const fill = HEX.test(color ?? "") ? color : STRONG[color] ?? t.raised;
  return h_flex().size(size).flex_none().items_center().justify_center().rounded(Math.round(size * 0.28))
    .bg(emoji ? tint(fill, "40") : fill).text_size(Math.round(size * 0.54)).font_bold().text_color("#ffffff")
    .child(emoji ? text : String(text)[0].toUpperCase());
}

export function chip(t, id, label, color, onClick, tip) {
  return h_flex().id(id).h(18).px(6).gap(4).flex_none().items_center().rounded(5).text_size(11)
    .bg(tint(color, "1f")).text_color(color)
    .when(Boolean(onClick), (el) => el.cursor_pointer().hover((s) => s.bg(tint(color, "40"))).on_mouse_down("left", stop).on_mouse_up("left", stop)
      .on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); }))
    .when(Boolean(tip), (el) => el.tooltip(tip)).child(label);
}

const CHECKS = { pass: "✓", fail: "✗", run: "●", none: "" };
export function prChip(t, id, pr) {
  if (!pr) return null;
  const c = pr.state === "MERGED" ? t.ansi5 : pr.state === "CLOSED" ? t.dim : pr.checks === "fail" ? t.ansi1 : pr.checks === "run" ? t.ansi3 : pr.isDraft ? t.muted : t.ansi2;
  const mark = pr.state === "OPEN" ? CHECKS[pr.checks] : "";
  const what = pr.state === "OPEN" ? (pr.isDraft ? "draft" : "open") + ({ pass: ", checks passed", fail: ", checks failed", run: ", checks running" }[pr.checks] ?? "") : pr.state.toLowerCase();
  return chip(t, id, `#${pr.number}${mark ? " " + mark : ""}`, c, () => openUrl(pr.url), `${pr.title} (${what})`);
}

export const JIRA_COLOR = (t, category) => (category === "done" ? t.ansi2 : category === "indeterminate" ? t.ansi4 : t.muted);
export function ticketChip(t, id, key, issue, onClick) {
  if (!key) return null;
  return chip(t, id, key, JIRA_COLOR(t, issue?.status?.statusCategory?.key), onClick, issue ? `${issue.summary} (${issue.status?.name})` : key);
}

export function button(t, id, label, onClick, { primary = false, color, icon, disabled = false, tip, small = false } = {}) {
  return h_flex().id(id).h(small ? 22 : 26).px(small ? 8 : 10).gap(6).flex_none().items_center().rounded(6).text_size(small ? 11 : 12)
    .border_1().border_color(primary ? t.solid : t.border).bg(primary ? t.solid : t.surface)
    .text_color(primary ? t.solid_foreground : color ?? t.foreground)
    .when(disabled, (el) => el.opacity(0.5))
    .when(!disabled, (el) => el.cursor_pointer().hover((s) => (primary ? s.opacity(0.9) : s.bg(t.hover))).on_mouse_down("left", stop).on_mouse_up("left", stop)
      .on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); }))
    .when(Boolean(tip), (el) => el.tooltip(tip))
    .when(Boolean(icon), (el) => el.child(svg(icon).size(13).flex_none())).child(label);
}

export function bar(t, percent, color, height = 6) {
  return div().relative().flex_1().min_w(20).h(height).rounded(height / 2).bg(t.raised).overflow_hidden()
    .child(div().absolute().left(0).top(0).h(height).rounded(height / 2).w(`${Math.max(1, Math.min(100, percent))}%`).bg(color));
}
export const loadColor = (t, percent) => (percent >= 90 ? t.ansi1 : percent >= 70 ? t.ansi3 : t.ansi2);

// "Fix login - GitHub Copilot" -> "Fix login".
export const cleanTitle = (s) => String(s ?? "").replace(/\s+[-–—|]\s+GitHub Copilot\s*$/i, "").trim();
