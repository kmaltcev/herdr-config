"""What each Copilot session is doing, from its own files. Reads only.

argv[1]: {"pids": {"<pid>": "<key from last time>"}, "argv": {"<pid>": "<session id>"}, "days": 3}
Prints {"agents": {"<pid>": {...} | {"same": true}}, "lost": [...]}.
"""
import glob, json, os, subprocess, sys, time

ROOT = os.path.expanduser("~/.copilot/session-state")
TAIL = 700_000


def tail(path, size=TAIL):
    with open(path, "rb") as f:
        f.seek(0, 2)
        end = f.tell()
        f.seek(max(0, end - size))
        lines = f.read().split(b"\n")
    if end > size:
        lines = lines[1:]
    for line in lines:
        try:
            yield json.loads(line)
        except ValueError:
            pass


def workspace(d):
    out = {}
    try:
        with open(os.path.join(d, "workspace.yaml"), encoding="utf-8") as f:
            for line in f:
                k, sep, v = line.rstrip("\n").partition(": ")
                if sep and k in ("name", "cwd", "repository", "branch"):
                    v = v.strip()
                    if len(v) > 1 and v[0] == v[-1] and v[0] in "'\"":
                        v = v[1:-1]
                    out[k] = v
    except OSError:
        pass
    return out


def short(s, n):
    s = " ".join(str(s or "").split())
    return s if len(s) <= n else s[: n - 1] + "…"


def session(d):
    ctx = model = credits = None
    task = doing = ""
    asks = {}
    for e in tail(os.path.join(d, "events.jsonl")):
        t, x = e.get("type"), e.get("data") or {}
        if t == "session.usage_record":
            u = x.get("usage") or {}
            if u.get("interactionType") in (None, "conversation-agent", "conversation-user") and u.get("maxPromptTokens"):
                ctx = round(100 * (u.get("inputTokens") or 0) / u["maxPromptTokens"])
                model = u.get("modelDisplayName") or u.get("model")
        elif t == "session.compaction_complete":
            if x.get("postCompactionTokens") and x.get("tokenLimit"):
                ctx = round(100 * x["postCompactionTokens"] / x["tokenLimit"])
        elif t == "session.usage_checkpoint":
            credits = (x.get("totalNanoAiu") or 0) / 1e9
        elif t == "user.message":
            if e.get("agentId"):
                continue
            text = str(x.get("content") or "")
            if text.strip() and not text.lstrip().startswith("<"):
                task, doing = short(text, 240), ""
        elif t == "assistant.message":
            if e.get("agentId") or x.get("parentToolCallId"):
                continue
            tools = [r.get("intentionSummary") for r in x.get("toolRequests") or [] if r.get("intentionSummary")]
            doing = short(tools[-1] if tools else x.get("content"), 200) or doing
        elif t == "permission.requested":
            p = x.get("permissionRequest") or {}
            asks[x.get("requestId")] = {
                "kind": p.get("kind"),
                "what": short(p.get("intention"), 200),
                "command": short(p.get("fullCommandText") or p.get("fileName") or p.get("path") or p.get("url"), 400),
            }
        elif t == "permission.completed":
            asks.pop(x.get("requestId"), None)
    return {
        "ctx": ctx, "model": model, "credits": credits, "task": task, "doing": doing,
        "ask": list(asks.values())[-1] if asks else None,
    }


def mtime(d):
    try:
        return os.stat(os.path.join(d, "events.jsonl")).st_mtime
    except OSError:
        return 0


def last_type(d):
    last = None
    for e in tail(os.path.join(d, "events.jsonl"), 200_000):
        last = e.get("type")
    return last


def main():
    q = json.loads(sys.argv[1]) if len(sys.argv) > 1 else {}
    locks, owners = {}, {}
    for lock in glob.glob(ROOT + "/*/inuse.*.lock"):
        pid = lock.rsplit("inuse.", 1)[1][:-5]
        locks.setdefault(pid, []).append(os.path.dirname(lock))
        owners.setdefault(os.path.dirname(lock), []).append(pid)

    agents = {}
    for pid, key in (q.get("pids") or {}).items():
        dirs = locks.get(pid) or []
        if not dirs and (q.get("argv") or {}).get(pid):
            dirs = [os.path.join(ROOT, os.path.basename(q["argv"][pid]))]
        d = max(dirs, key=mtime, default=None)
        if not d or not mtime(d):
            continue
        now = "%s:%d" % (os.path.basename(d), int(mtime(d) * 1000))
        if now == key:
            agents[pid] = {"same": True}
            continue
        try:
            agents[pid] = {"key": now, "sid": os.path.basename(d), **workspace(d), **session(d)}
        except OSError:
            pass

    # Lost: nobody runs it any more and it never said goodbye (a clean exit writes session.shutdown last).
    ps = subprocess.run(["ps", "-axo", "pid=,command="], capture_output=True, text=True).stdout
    alive = {l.split(None, 1)[0] for l in ps.splitlines() if "copilot" in l}
    lost, since = [], time.time() - 86400 * (q.get("days") or 3)
    for entry in os.scandir(ROOT):
        at = mtime(entry.path)
        # A minute's grace: a session just starting or just closing isn't lost.
        if at < since or at > time.time() - 60 or any(p in alive for p in owners.get(entry.path, [])):
            continue
        if last_type(entry.path) in ("session.shutdown", None):
            continue
        w = workspace(entry.path)
        if w.get("cwd") and os.path.isdir(w["cwd"]):
            lost.append({"sid": entry.name, "at": int(at * 1000), **w})
    lost.sort(key=lambda s: -s["at"])
    json.dump({"agents": agents, "lost": lost}, sys.stdout)


main()
