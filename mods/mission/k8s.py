"""One cluster's pods, each ok, warn or bad (the dots in the sidebar). Reads only (`kubectl get`). argv: context, namespace."""
import json, subprocess, sys, time
from datetime import datetime

BAD = {"CrashLoopBackOff", "ImagePullBackOff", "ErrImagePull", "CreateContainerConfigError", "CreateContainerError", "InvalidImageName", "RunContainerError"}


def ms(iso):
    try:
        return int(datetime.fromisoformat(iso.replace("Z", "+00:00")).timestamp() * 1000)
    except (AttributeError, ValueError):
        return None


def pod(o, now):
    m, s = o["metadata"], o.get("status", {})
    cs, phase = s.get("containerStatuses") or [], s.get("phase", "")
    reasons, last = set(), 0
    for c in (s.get("initContainerStatuses") or []) + cs:
        reasons.add(((c.get("state") or {}).get("waiting") or {}).get("reason", ""))
        last = max(last, ms(((c.get("lastState") or {}).get("terminated") or {}).get("finishedAt")) or 0)
    created = ms(m.get("creationTimestamp"))
    old = bool(created and now - created > 300_000)
    stuck = old and (phase == "Pending" or (phase == "Running" and not all(c.get("ready") for c in cs)))
    if m.get("deletionTimestamp"):
        level = "ok"
    elif reasons & BAD or phase in ("Failed", "Unknown") or stuck:
        level = "bad"
    else:
        level = "warn" if now - last < 3_600_000 else "ok"
    return {"n": m["name"], "level": level}


def main():
    ctx, ns = sys.argv[1], sys.argv[2]
    r = subprocess.run(["kubectl", "--context", ctx, "-n", ns, "get", "pods", "-o", "json", "--request-timeout=20s"],
                       capture_output=True, text=True)
    if not r.stdout.strip():
        print((r.stderr or "kubectl failed").strip()[-400:], file=sys.stderr)
        sys.exit(1)
    now = time.time() * 1000
    items = json.loads(r.stdout).get("items", [])
    json.dump({"pods": [pod(o, now) for o in items if o.get("status", {}).get("phase") != "Succeeded"]}, sys.stdout)


main()
