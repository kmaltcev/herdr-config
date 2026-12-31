// aws-sso: once a day, the first time you use Herdr after the start time (10:00 by default,
// Sunday to Thursday), start a fresh AWS SSO login, whether or not the old one still works: one
// login covers every profile with the same start URL. The browser opens for approval; a toast says
// how it went. Docked in a 0px block; nothing to draw.
// It waits for the VPN and for AWS to be reachable, and tries again when a login failed because the
// connection dropped. Any other failure leaves a toast that logs in again when clicked.
// `aws-sso.login` (palette: "AWS SSO login") runs it now, whatever the day or time.

import { View, div } from "gpui-kit";
import { exec, notify, closeOverlay, appHome, window, nextCommand, checking, readTextFile } from "herdr";
import * as fs from "fs/promises";
import { loadSettings } from "./settings.js";

const DEFAULTS = { enabled: true, profile: "feeds-dyaws", after: "10:00", days: "sun-thu", vpn: true };
const DAYS = { "sun-thu": [0, 1, 2, 3, 4], "mon-fri": [1, 2, 3, 4, 5], every: [0, 1, 2, 3, 4, 5, 6] };
const DIR = () => `${appHome()}/data/aws-sso`;
const FILE = () => `${DIR()}/state.json`;

const pad = (n) => String(n).padStart(2, "0");
const today = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function minutes(hhmm) {
  const m = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(String(hhmm ?? ""));
  return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : 600;
}
// aws through the person's interactive login shell, so it gets what their terminal gets
// (~/.zshrc: a corporate CA bundle, PATH). The profile goes in as $1, never into the script.
async function aws(shell, args, profile, timeout) {
  return exec(shell, ["-ilc", `aws ${args} --profile "$1"`, "aws-sso", profile], { timeout })
    .catch((e) => ({ code: -1, stdout: "", stderr: e.message }));
}
// A VPN tunnel is a utun interface with an IPv4 address (macOS keeps address-less ones of its own).
const VPN = `ifconfig | awk '/^[a-z]/ { tun = /^utun/ } tun && $1 == "inet" { found = 1 } END { exit !found }'`;
// Reaches what `aws sso login` needs: the start page and the sign-in service of its region.
const REACH = `url=$(aws configure get sso_start_url --profile "$1"); region=$(aws configure get sso_region --profile "$1")
for u in $url \${region:+https://oidc.$region.amazonaws.com/}; do curl -sS -o /dev/null -m 8 "$u" || exit 1; done`;
const RETRY = { name: "aws-sso.login", args: {} };
const STAY = 12 * 3600000; // a toast to act on stays until it's clicked
const MAX_TRIES = 3; // automatic logins a day, when the connection keeps dropping
const lastLine = (s) => String(s ?? "").trim().split("\n").filter(Boolean).pop() ?? "";

export default class AwsSso extends View {
  init(_props, cx) {
    if (checking()) return;
    this.settings = DEFAULTS;
    this.last = null; // the day it last ran, YYYY-MM-DD
    this.busy = false;
    this.failed = null; // the retry toast on screen
    this.told = null; // the day it said it's waiting for a connection
    this.tries = { day: null, n: 0 };
    this.shell = "/bin/zsh";
    cx.spawn(async (cx) => {
      try {
        const r = await exec("/bin/sh", ["-c", 'printf %s "$SHELL"']);
        if (r.code === 0 && r.stdout.trim()) this.shell = r.stdout.trim();
      } catch {}
      const { settings, problems } = await loadSettings("aws-sso", DEFAULTS);
      this.settings = settings;
      for (const problem of problems) console.warn(`aws-sso mod.json settings: ${problem}`);
      try { this.last = JSON.parse((await readTextFile(FILE())) ?? "{}").last ?? null; } catch {}
      this.tick(cx);
    });
    cx.timer.every(30000, (cx) => this.tick(cx));
    cx.spawn(async (cx) => {
      for (;;) {
        if (String(await nextCommand()) === "login") this.run(cx, true);
      }
    });
  }

  // Due: enabled, an allowed day, past the start time, not done today, and you're at Herdr.
  due() {
    const s = this.settings, now = new Date(), w = window();
    if (!s.enabled || !s.profile || this.busy || this.last === today(now)) return false;
    if (!(DAYS[s.days] ?? DAYS["sun-thu"]).includes(now.getDay())) return false;
    if (now.getHours() * 60 + now.getMinutes() < minutes(s.after)) return false;
    return Boolean(w?.active && w?.visible);
  }

  tick(cx) {
    if (this.due()) this.run(cx, false);
  }

  async remember(day = today()) {
    this.last = day;
    try {
      await fs.mkdir(DIR(), { recursive: true });
      await fs.writeFile(FILE(), JSON.stringify({ last: this.last }) + "\n");
    } catch (e) { console.warn(`aws-sso: could not save state: ${e.message}`); }
  }

  // What's missing for a login ("VPN" or "internet"), or null.
  async missing() {
    if (this.settings.vpn) {
      const r = await exec("/bin/sh", ["-c", VPN]).catch(() => null);
      if (r?.code === 1) return "VPN";
    }
    const r = await exec(this.shell, ["-ilc", REACH, "aws-sso", this.settings.profile], { timeout: 30000 }).catch(() => null);
    return r?.code === 0 ? null : "internet";
  }

  // Marked done before an automatic login, so one left unapproved doesn't reopen the browser all day.
  // Without a connection the day stays open, and tick() tries again.
  run(cx, manual) {
    if (this.busy) return;
    this.busy = true;
    if (this.failed) { try { closeOverlay(this.failed); } catch {} }
    this.failed = null;
    const profile = this.settings.profile;
    cx.spawn(async () => {
      try {
        const missing = await this.missing();
        if (missing && manual) {
          this.failed = notify({ title: `AWS SSO: no ${missing} connection`, body: "Connect, then click to log in.", level: "error", timeout: STAY, action: RETRY });
          return;
        }
        if (missing) {
          if (this.told !== today()) notify({ title: `AWS SSO: waiting for ${missing}`, body: "Logs in once you're connected.", level: "warning", timeout: 8000 });
          this.told = today();
          return;
        }
        if (!manual) {
          this.tries = { day: today(), n: this.tries.day === today() ? this.tries.n + 1 : 1 };
          await this.remember();
        }
        notify({ title: "AWS SSO", body: `Approve the login in your browser (${profile}).`, level: "info", timeout: 8000 });
        const r = await aws(this.shell, "sso login", profile, 600000);
        if (r.code === 0) {
          if (manual) await this.remember();
          notify({ title: "AWS SSO", body: `Logged in (${profile}).`, level: "success", timeout: 5000 });
          return;
        }
        console.warn(`aws-sso: login failed (${r.code}): ${lastLine(r.stderr || r.stdout)}`);
        const lost = await this.missing();
        if (lost && !manual && this.tries.n < MAX_TRIES) {
          await this.remember(null);
          notify({ title: `AWS SSO: lost ${lost}`, body: "Tries again once you're connected.", level: "warning", timeout: 8000 });
        } else this.failed = notify({
          title: "AWS SSO login failed, click to retry",
          body: lost ? `No ${lost} connection` : lastLine(r.stderr || r.stdout) || `exit ${r.code}`,
          level: "error", timeout: STAY, action: RETRY,
        });
      } finally {
        this.busy = false;
      }
    });
  }

  render() {
    return div();
  }
}
