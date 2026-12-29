// What the collector (data.js) knows, held in memory: every copy of this mod shares the module. Only a counter goes
// through Herdr's shared state (to redraw the others), so Jira text and cluster details never reach shared.json.
import { shared, setShared } from "herdr";

export const CLUSTERS = [
  { id: "dev", context: "1.feeds-dev", color: "ansi2" },
  { id: "stg", context: "2.feeds-stg", color: "ansi3" },
  { id: "prod-us", context: "3.feeds-prod-us-east-1", color: "ansi1" },
  { id: "prod-eu", context: "4.feeds-prod-eu-central-1", color: "ansi1" },
];
export const NAMESPACE = "datafeeds";
export const JIRA = "https://dynamicyield.atlassian.net";
export const TICKET = /\b(DY-\d+)\b/i;

export const store = {
  agents: {},  // terminal -> what its Copilot session says (collect.py)
  lost: [],    // sessions that ended without a goodbye
  git: {},     // folder -> { root, main, repo, branch, pr }
  k8s: {},     // cluster id -> { at, error, pods: [{ n, level }] }
  jira: { at: 0, error: null, issues: [], extra: {} },
  tabDrag: null, // a tab pressed in the top bar, which the sidebar takes over
  ask: null,   // data.js puts its refresh functions here
};

const REV = "mission.rev";
export const bump = () => setShared(REV, ((shared(REV) ?? 0) + 1) % 1e6);
// Reading it in render keeps the reader redrawn on bump().
export const rev = () => shared(REV) ?? 0;

export const ticketOf = (text) => String(text ?? "").match(TICKET)?.[1]?.toUpperCase() ?? null;
export function issueOf(key) {
  return key ? store.jira.issues.find((i) => i.key === key) ?? store.jira.extra[key] ?? null : null;
}

// Everything known about an agent: Herdr's live status, its session, its checkout, PR and ticket.
export function describe(a, cwd) {
  const s = store.agents[a.address] ?? {};
  const g = store.git[cwd ?? s.cwd] ?? store.git[s.cwd] ?? null;
  const branch = g?.branch ?? s.branch ?? null;
  const key = ticketOf(branch) ?? ticketOf(g?.pr?.title) ?? ticketOf(s.name) ?? ticketOf(s.task);
  return { ...s, git: g, branch, pr: g?.pr ?? null, ticket: key };
}
