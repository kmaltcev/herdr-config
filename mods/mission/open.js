// Going places: this mod's own tabs, agents, terminals.
import { agents, closeOverlay, focused, openOverlay, run, spaces } from "herdr";

export const VIEW_NAMES = { board: "Mission", jira: "Jira" };
export const VIEW_ICONS = { Mission: "mods/mission/icons/mission.svg", Jira: "mods/sidebar-nav/jira.svg", GitHub: "mods/sidebar-nav/issues.svg" };

// A view's tab in the shown space, made once and then gone back to.
export function openView(view) {
  const name = VIEW_NAMES[view], space = spaces().find((s) => s.id === focused()?.space) ?? spaces().find((s) => s.active);
  const tab = space?.tabs.find((c) => c.named && c.name === name);
  if (tab) run("tab.select", { id: tab.id });
  else run("tab.new", { name, mod: "mission", props: { view } });
}

// k9s on a cluster, in its tab of the shown space. Same name as the kubernetes mod gives it, so each finds the other's.
export function openK9s({ id, context }) {
  const name = `k9s · ${id}`, tab = spaces().find((s) => s.active)?.tabs.find((c) => c.named && c.name === name);
  if (tab) run("tab.select", { id: tab.id });
  else run("tab.new", { name, argv: ["k9s", "--context", context] });
}

export const openTicket = (key) => openOverlay({ mod: "mission", kind: "dialog", width: 760, height: 0.82, props: { view: "ticket", key } });

export function goAgent(address, overlay) {
  if (overlay) closeOverlay(overlay);
  run("agent.focus", { terminal: address });
}

// Copilot takes its first message as -i; a bare argument is rejected.
export function startAgent({ name, folder, prompt, space }) {
  run("tab.new", { name, ...(space ? { space } : {}), ...(folder ? { folder } : {}), argv: ["copilot", "-i", prompt] });
}

export function revive(s) {
  const space = spaces().find((x) => !x.machine && (x.folder === s.cwd)) ?? spaces().find((x) => x.active && !x.machine) ?? spaces().find((x) => !x.machine);
  run("tab.new", { ...(space ? { space: space.id } : {}), folder: s.cwd, argv: ["copilot", `--resume=${s.sid}`], focus: false });
}

export const needy = () => agents().filter((a) => a.status === "blocked");
