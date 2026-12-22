// GitHub Copilot: monthly quota from /copilot_internal/user (helpers/copilot-usage.sh).
import { makeWindow, okReport, errorReport, unavailableReport, toEpoch } from "../lib/report.js";

const SOURCE = "gh api";
const MONTH = 30 * 24 * 3600;
const NAMES = { premium_interactions: ["mo", "Monthly premium requests"], chat: ["chat", "Monthly chat"], completions: ["cmp", "Monthly completions"] };

export function parse(text, now) {
  let data;
  try { data = JSON.parse(String(text ?? "").trim()); } catch { return errorReport(SOURCE, "No reply from gh", now); }
  const resetsAt = toEpoch(data.quota_reset_date_utc ?? data.quota_reset_date);
  const windows = Object.entries(data.quota_snapshots ?? {})
    .filter(([k, q]) => NAMES[k] && q && !q.unlimited && Number.isFinite(Number(q.percent_remaining)))
    .map(([k, q]) => makeWindow({ id: k, short: NAMES[k][0], long: NAMES[k][1], percent: 100 - Number(q.percent_remaining), resetsAt, durationSec: MONTH }));
  if (windows.length === 0) return unavailableReport(SOURCE, "No usage limit on this Copilot seat", now);
  return okReport(SOURCE, now, windows, data.copilot_plan ?? null);
}

export default {
  id: "copilot",
  name: "Copilot",
  icon: "mods/usage-limits/icons/copilot.svg",
  helper: "helpers/copilot-usage.sh",
  parse,
};
