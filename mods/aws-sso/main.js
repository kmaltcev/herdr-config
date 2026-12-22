// aws-sso: once a day, the first time you use Herdr after the start time (10:00 by default,
// Sunday to Thursday), log in to AWS SSO if the profile's session has expired. The browser
// opens for approval; a toast says how it went. Docked in a 0px block; nothing to draw.
// `aws-sso.login` (palette: "AWS SSO login") runs it now, whatever the day or time.

import { View, div } from "gpui-kit";
import { exec, notify, appHome, window, nextCommand, checking, readTextFile } from "herdr";
import * as fs from "fs/promises";
import { loadSettings } from "./settings.js";

const DEFAULTS = { enabled: true, profile: "feeds-dyaws", after: "10:00", days: "sun-thu" };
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
const lastLine = (s) => String(s ?? "").trim().split("\n").filter(Boolean).pop() ?? "";

export default class AwsSso extends View {
  init(_props, cx) {
    if (checking()) return;
    this.settings = DEFAULTS;
    this.last = null; // the day it last ran (checked or logged in), YYYY-MM-DD
    this.busy = false;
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

  async remember() {
    this.last = today();
    try {
      await fs.mkdir(DIR(), { recursive: true });
      await fs.writeFile(FILE(), JSON.stringify({ last: this.last }) + "\n");
    } catch (e) { console.warn(`aws-sso: could not save state: ${e.message}`); }
  }

  // manual: from the palette; says so when the session is still valid.
  run(cx, manual) {
    if (this.busy) return;
    this.busy = true;
    const profile = this.settings.profile;
    cx.spawn(async () => {
      try {
        if (!manual) await this.remember();
        const who = await aws(this.shell, "sts get-caller-identity", profile, 60000);
        if (who?.code === 0) {
          if (manual) notify({ title: "AWS SSO", body: `Already logged in (${profile}).`, level: "success", timeout: 4000 });
          return;
        }
        notify({ title: "AWS SSO", body: `Session expired: approve the login in your browser (${profile}).`, level: "info", timeout: 8000 });
        const r = await aws(this.shell, "sso login", profile, 600000);
        if (r.code === 0) notify({ title: "AWS SSO", body: `Logged in (${profile}).`, level: "success", timeout: 5000 });
        else notify({
          title: "AWS SSO login failed",
          body: `${lastLine(r.stderr || r.stdout) || `exit ${r.code}`}. Click to retry in a tab.`,
          level: "error",
          action: { name: "tab.new", args: { name: "AWS SSO", argv: ["aws", "sso", "login", "--profile", profile] } },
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
