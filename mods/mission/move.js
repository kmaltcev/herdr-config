// Moving a tab within its space or to another one of the same machine. Herdr has no command for the second: move.py does it.
import { appHome, exec, notify, run, spaces } from "herdr";

const local = (id, machine) => (machine && id.startsWith(`${machine}/`) ? id.slice(machine.length + 1) : id);
const holding = (tab) => spaces().find((s) => s.tabs.some((c) => c.id === tab));

// before: the tab it goes in front of; none: last.
export async function moveTab(tab, target, before = null) {
  const from = holding(tab), to = spaces().find((s) => s.id === target);
  if (!from || !to || before === tab) return;
  const rest = to.tabs.filter((c) => c.id !== tab), at = before ? rest.findIndex((c) => c.id === before) : rest.length;
  if (from.id === to.id) {
    if (from.tabs.findIndex((c) => c.id === tab) !== at) run("tab.move", { id: tab, index: at + 1 });
    return;
  }
  if ((from.machine ?? null) !== (to.machine ?? null)) return notify({ title: "A tab can't move to another computer", level: "error" });
  const shown = from.active && from.tabs.find((c) => c.id === tab)?.active, m = from.machine ?? "";
  try {
    const r = await exec("python3", [`${appHome()}/mods/mission/move.py`, local(tab, m), local(to.id, m), String(at), ...(m ? [m] : [])], { timeout: 20000 });
    if (r.code !== 0) throw new Error(r.stderr.trim().split("\n").pop());
  } catch (e) { return notify({ title: "The tab didn't move", body: String(e?.message ?? e), level: "error" }); }
  // The tab on screen takes the person along; any other moves quietly.
  if (!shown) return;
  for (let i = 0; i < 40 && holding(tab)?.id !== to.id; i++) await exec("sleep", ["0.05"]);
  run("space.select", { id: to.id });
  run("tab.select", { id: tab });
}
