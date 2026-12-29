"""Moves a tab to another space of the same machine: its splits, sizes and running programs stay as they are.

argv: <tab> <space> <index from 0, -1 for last> [machine]   (ids as that machine knows them, without "machine/")
The machine's core keeps the layout as a versioned document. The write names the version it read, so a change made
meanwhile is never overwritten: it is read again and retried. A space left without tabs goes, as when its last tab closes.
"""
import json, subprocess, sys

DOC = "herdr-app"


class Core:
    def __init__(self, machine):
        self.on = {"on": machine} if machine else {}
        self.p = subprocess.Popen(["hc", "connect"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        self.n = 0

    def call(self, method, **params):
        self.n += 1
        self.p.stdin.write(json.dumps({"jsonrpc": "2.0", "id": self.n, "method": method, "params": {**params, **self.on}}) + "\n")
        self.p.stdin.flush()
        for line in self.p.stdout:
            m = json.loads(line)
            if m.get("id") == self.n:
                return m
        sys.exit("herdr-core did not answer")


def terminals(node):
    t = (node.get("content") or {}).get("terminal")
    return ([t] if t else []) + [x for c in node.get("children") or [] for x in terminals(c)]


def move(doc, tab, space, index):
    source = next((s for s in doc["spaces"] if any(t["id"] == tab for t in s["tabs"])), None)
    target = next((s for s in doc["spaces"] if s["id"] == space), None)
    if not source or not target:
        sys.exit("That tab or space is gone")
    item = next(t for t in source["tabs"] if t["id"] == tab)
    at = len(target["tabs"]) if index < 0 else index
    if source is target and source["tabs"].index(item) < at:
        at -= 1
    source["tabs"].remove(item)
    target["tabs"].insert(at, item)
    if not source["tabs"]:
        doc["spaces"].remove(source)
    return item


def main():
    tab, space, index = sys.argv[1], sys.argv[2], int(sys.argv[3])
    machine = sys.argv[4] if len(sys.argv) > 4 else ""
    core = Core(machine)
    for _ in range(5):
        got = core.call("doc.get", name=DOC)
        if "error" in got:
            sys.exit(got["error"]["message"])
        doc, version = got["result"]["value"], got["result"]["version"]
        item = move(doc, tab, space, index)
        done = core.call("doc.set", name=DOC, value=doc, version=version)
        if "result" in done:
            break
        if done["error"].get("data", {}).get("kind") != "conflict":
            sys.exit(done["error"]["message"])
    else:
        sys.exit(done["error"]["message"])
    # Herdr's labels say where a terminal belongs.
    for t in terminals(item["root"]):
        subprocess.run(["hc", "label", f"{machine}/{t}" if machine else t, f"herdr.space={space}"], stdout=subprocess.DEVNULL, check=True)


main()
