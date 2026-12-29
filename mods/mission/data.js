// The collector: one hidden copy per layout (a 0px block) that keeps store.js fresh. Everything here only reads.
import { div } from "gpui-kit";
import { agents, appHome, checking, exec, hc, panes, spaces, window } from "herdr";
import { CLUSTERS, NAMESPACE, bump, store, ticketOf } from "./store.js";

const SECOND = 1000, MINUTE = 60 * SECOND;
const FIELDS = "summary,status,priority,issuetype,parent,updated";
const PR_FIELDS = "number,title,url,state,isDraft,statusCheckRollup";
const twg = (args) => exec("twg", [...args, "--mode", "agent", "-o", "json", "--output-summary", "none"], { timeout: MINUTE });

export async function twgJson(args) {
  const r = await twg(args);
  if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim().slice(0, 400) || "twg failed. Is it logged in? Run: twg auth login");
  return JSON.parse(r.stdout)?.data;
}

function checksOf(list) {
  if (!list?.length) return "none";
  const states = list.map((c) => c.conclusion || c.state || c.status);
  if (states.some((s) => ["FAILURE", "ERROR", "TIMED_OUT", "CANCELLED", "ACTION_REQUIRED", "STARTUP_FAILURE"].includes(s))) return "fail";
  return states.every((s) => ["SUCCESS", "NEUTRAL", "SKIPPED"].includes(s)) ? "pass" : "run";
}

async function git(folder, ...args) {
  const r = await exec("git", ["--no-optional-locks", "-C", folder, ...args], { timeout: 10 * SECOND });
  return r.code === 0 ? r.stdout.trim() : null;
}

async function pullRequest(folder, g) {
  if (!g.branch || ["main", "master", "HEAD"].includes(g.branch) || !/github/.test(g.remote ?? "")) return null;
  const r = await exec("gh", ["pr", "list", "--head", g.branch, "--state", "all", "--limit", "1", "--json", PR_FIELDS], { cwd: folder, timeout: 30 * SECOND });
  if (r.code !== 0) throw new Error(r.stderr);
  const pr = JSON.parse(r.stdout)[0];
  return pr ? { number: pr.number, title: pr.title, url: pr.url, state: pr.state, isDraft: pr.isDraft, checks: checksOf(pr.statusCheckRollup) } : null;
}
// Running checks are worth asking about; a settled PR or none isn't.
const prAge = (pr) => (!pr ? 15 : pr.state !== "OPEN" ? 30 : pr.checks === "run" ? 1.5 : 5) * MINUTE;

export class Data {
  init(_props, cx) {
    if (checking()) return;
    this.busy = {};
    this.at = {};
    store.ask = {
      k8s: (id, cx) => this.once(cx, `k8s:${id}`, () => this.k8s(CLUSTERS.find((c) => c.id === id))),
      jira: (cx) => this.once(cx, "jira", () => this.jira()),
    };
    this.tick(cx);
    cx.timer.every(3 * SECOND, (cx) => this.tick(cx));
  }

  once(cx, key, work) {
    if (this.busy[key]) return;
    this.busy[key] = true;
    this.at[key] = Date.now();
    cx.spawn(async () => {
      try { if ((await work()) !== false) bump(); }
      catch (e) { console.warn(`mission ${key}: ${String(e?.message ?? e).slice(0, 300)}`); }
      finally { this.busy[key] = false; }
    });
  }
  every(cx, key, ms, work) {
    if (Date.now() - (this.at[key] ?? 0) >= ms) this.once(cx, key, work);
  }

  tick(cx) {
    if (window()?.visible === false) return;
    this.every(cx, "sessions", 4 * SECOND, () => this.sessions());
    this.every(cx, "git", 10 * SECOND, () => this.git());
    this.every(cx, "jira", 5 * MINUTE, () => this.jira());
    this.every(cx, "tickets", 30 * SECOND, () => this.tickets());
    for (const c of CLUSTERS) this.every(cx, `k8s:${c.id}`, 3 * MINUTE, () => this.k8s(c));
    // Ages ("3m") move without anything else changing.
    this.every(cx, "clock", 30 * SECOND, async () => {});
  }

  async sessions() {
    const mine = agents().filter((a) => a.app === "copilot" && !a.address.includes("/"));
    const pids = {}, argv = {}, who = {};
    for (const a of mine) {
      const r = await hc(["get", "--json", a.address]);
      if (r.code !== 0) continue;
      const f = JSON.parse(r.stdout).foreground;
      if (!f?.pid) continue;
      const pid = String(f.pid), held = store.agents[a.address];
      who[pid] = a.address;
      pids[pid] = held?.pid === pid ? held.key : "";
      const at = (f.argv ?? []).findIndex((x) => /^--(session-id|resume)/.test(x));
      if (at >= 0) argv[pid] = f.argv[at].includes("=") ? f.argv[at].split("=")[1] : f.argv[at + 1];
    }
    const r = await exec("python3", [`${appHome()}/mods/mission/collect.py`, JSON.stringify({ pids, argv, days: 3 })], { timeout: 20 * SECOND });
    if (r.code !== 0) throw new Error(r.stderr);
    const out = JSON.parse(r.stdout), next = {};
    let changed = JSON.stringify(out.lost) !== JSON.stringify(store.lost);
    for (const [pid, s] of Object.entries(out.agents)) {
      const address = who[pid], held = store.agents[address];
      if (s.same) { next[address] = held; continue; }
      changed = true;
      // The log's tail may no longer reach the task or the total: keep what was read earlier.
      const same = held?.sid === s.sid;
      next[address] = { ...s, pid, task: s.task || (same ? held.task : ""), credits: s.credits ?? (same ? held.credits : null), ctx: s.ctx ?? (same ? held.ctx : null) };
    }
    if (Object.keys(next).length !== Object.keys(store.agents).length) changed = true;
    store.agents = next;
    store.lost = out.lost;
    return changed;
  }

  // Checkouts of every space and agent, and the pull request of each one's branch.
  async git() {
    const live = new Set(), local = spaces().filter((s) => !s.machine), tabs = new Set(local.flatMap((s) => s.tabs.map((c) => c.id)));
    for (const p of panes()) if (p.cwd && tabs.has(p.tab)) live.add(p.cwd);
    for (const s of Object.values(store.agents)) if (s?.cwd) live.add(s.cwd);
    let changed = false;
    for (const folder of live) {
      const held = store.git[folder] ?? {};
      const out = await git(folder, "rev-parse", "--path-format=absolute", "--show-toplevel", "--git-common-dir", "--abbrev-ref", "HEAD");
      if (!out) { if (held.root !== null) { store.git[folder] = { root: null }; changed = true; } continue; }
      const [root, common, branch] = out.split("\n");
      const main = common.replace(/\/\.git$/, ""), moved = held.branch !== branch || held.root !== root;
      const next = moved ? { root, main, branch, repo: main.split("/").pop(), pr: null, prAt: 0 } : held;
      if (moved) { next.remote = await git(folder, "remote", "get-url", "origin"); store.git[folder] = next; changed = true; }
      if (Date.now() - next.prAt < prAge(next.pr)) continue;
      next.prAt = Date.now();
      try {
        const pr = await pullRequest(folder, next);
        if (JSON.stringify(pr) !== JSON.stringify(next.pr)) { next.pr = pr; changed = true; }
      } catch { /* offline or no access: the last answer stays */ }
    }
    for (const folder of Object.keys(store.git)) if (!live.has(folder)) delete store.git[folder];
    return changed;
  }

  async jira() {
    try {
      const data = await twgJson(["jira", "workitem", "query", "--jql", "assignee = currentUser() AND sprint in openSprints() ORDER BY rank", "--fields", FIELDS, "-n", "60"]);
      store.jira = { ...store.jira, at: Date.now(), error: null, issues: data?.issues ?? [] };
    } catch (e) { store.jira = { ...store.jira, error: String(e?.message ?? e) }; }
  }

  // Tickets named by a branch but outside the sprint: their titles and states.
  async tickets() {
    const known = new Set([...store.jira.issues.map((i) => i.key), ...Object.keys(store.jira.extra)]);
    const keys = new Set();
    for (const g of Object.values(store.git)) for (const k of [ticketOf(g.branch), ticketOf(g.pr?.title)]) if (k && !known.has(k)) keys.add(k);
    for (const s of Object.values(store.agents)) for (const k of [ticketOf(s?.name), ticketOf(s?.task)]) if (k && !known.has(k)) keys.add(k);
    if (!keys.size || !store.jira.at) return false;
    // One query each: a single unknown key fails a whole "key in (…)".
    for (const key of keys) {
      const data = await twgJson(["jira", "workitem", "query", "--jql", `key = ${key}`, "--fields", FIELDS, "-n", "1"]).catch(() => null);
      store.jira.extra[key] = data?.issues?.[0] ?? null;
    }
  }

  async k8s(c) {
    const r = await exec("python3", [`${appHome()}/mods/mission/k8s.py`, c.context, NAMESPACE], { timeout: 40 * SECOND });
    const held = store.k8s[c.id] ?? {};
    if (r.code !== 0) store.k8s[c.id] = { ...held, tried: Date.now(), error: r.stderr.trim().slice(-300) || "kubectl failed" };
    else store.k8s[c.id] = { at: Date.now(), tried: Date.now(), error: null, ...JSON.parse(r.stdout) };
  }

  render() { return div(); }
}
