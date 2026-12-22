// Code colors for the panel preview and viewer tabs, from mod.json `settings.syntax`:
// "editor" (a soft editor palette), "terminal" (the theme's ANSI colors) or "off".
import { theme, settings } from "herdr";
import { loadSettings } from "./settings.js";

const DEFAULTS = { syntax: "editor" };

const DARK = { keyword: "#c586c0", string: "#ce9178", comment: "#8b949e", punctuation: "#8b949e", function: "#dcdcaa", type: "#4ec9b0",
  number: "#b5cea8", constant: "#4fc1ff", boolean: "#569cd6", "string.escape": "#d7ba7d" };
const LIGHT = { keyword: "#cf222e", string: "#0a3069", comment: "#6e7781", punctuation: "#6e7781", function: "#8250df", type: "#953800",
  number: "#0550ae", constant: "#0550ae", boolean: "#0550ae", "string.escape": "#116329" };
// Comment markers (`//`, `/*`) are punctuation here, so the two share a color.
const TOKENS = ["keyword", "string", "comment", "punctuation", "function", "type", "number", "constant", "boolean", "string.escape"];

// Extension (or file name) to the grammar the editor ships; C-like and markup languages borrow the nearest one.
const LANG = {
  js: "javascript", mjs: "javascript", cjs: "javascript", jsx: "javascript", ts: "javascript", tsx: "javascript", mts: "javascript", cts: "javascript",
  py: "python", pyi: "python", rs: "rust", rb: "ruby", rake: "ruby", gemspec: "ruby", go: "go", php: "php", lua: "lua", scala: "scala", sc: "scala",
  java: "java", kt: "java", kts: "java", swift: "java", cs: "java", dart: "java", groovy: "java", gradle: "java",
  c: "c", h: "c", cpp: "cpp", cc: "cpp", cxx: "cpp", hpp: "cpp", hh: "cpp", hxx: "cpp",
  sh: "bash", bash: "bash", zsh: "bash", fish: "bash", ksh: "bash", env: "bash", dockerfile: "bash",
  json: "json", jsonc: "json", json5: "json", yml: "yaml", yaml: "yaml", toml: "yaml", ini: "yaml", cfg: "yaml", conf: "yaml", properties: "yaml",
  html: "html", htm: "html", xhtml: "html", xml: "html", svg: "html", plist: "html", xsd: "html", vue: "html", svelte: "html",
  css: "css", scss: "css", less: "css", sql: "sql", md: "markdown", markdown: "markdown", mdx: "markdown",
  mk: "make", makefile: "make", diff: "diff", patch: "diff",
};

const NAMES = new Set([".zshrc", ".zshenv", ".zprofile", ".zlogin", ".zlogout", ".bashrc", ".bash_profile", ".bash_aliases", ".bash_logout", ".profile", ".envrc", ".kshrc"]);
const SETTINGS = new Set([".gitconfig", ".npmrc", ".editorconfig", ".gitattributes", ".gitmodules", ".condarc", ".yarnrc"]);

// The highlighter's language for a file; env files (.env, .env.local, prod.env, .envrc) read as shell.
export function languageFor(path) {
  const name = path.split("/").pop().toLowerCase();
  if (NAMES.has(name) || /^\.env(\..+|rc)?$|\.env$/.test(name)) return "bash";
  if (SETTINGS.has(name)) return "yaml";
  const ext = name.includes(".") ? name.split(".").pop() : name;
  return LANG[ext] ?? LANG[name] ?? "text";
}

// Read once per load; Herdr reloads the mod when mod.json is saved.
let mode = null;
function syntaxMode() {
  mode ??= loadSettings("files-open-with", DEFAULTS).then(({ settings: s, problems }) => {
    for (const p of problems) console.warn(`files-open-with mod.json settings: ${p}`);
    return s.syntax;
  });
  return mode;
}

export async function syntaxColors() {
  const t = theme(), m = await syntaxMode();
  const plain = { variable: t.foreground, operator: t.foreground };
  return m === "off" ? { ...plain, ...Object.fromEntries(TOKENS.map(k => [k, t.foreground])) }
    : m === "terminal" ? { keyword: t.ansi5, string: t.ansi2, comment: t.dim, function: t.ansi4, type: t.ansi3, number: t.ansi1, constant: t.ansi6, punctuation: t.dim }
    : { ...plain, ...(settings().dark ? DARK : LIGHT) };
}
