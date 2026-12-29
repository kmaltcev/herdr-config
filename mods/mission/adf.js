// Jira's document format to Markdown: enough to read a ticket.
const MARKS = { strong: (s) => `**${s}**`, em: (s) => `*${s}*`, code: (s) => `\`${s}\``, strike: (s) => `~~${s}~~`, link: (s, m) => `[${s}](${m.attrs?.href ?? ""})` };

export function markdown(node, depth = 0) {
  if (!node) return "";
  if (typeof node === "string") return node;
  const kids = (sep = "") => (node.content ?? []).map((n) => markdown(n, depth)).join(sep), a = node.attrs ?? {};
  switch (node.type) {
    case "text": return (node.marks ?? []).reduce((s, m) => MARKS[m.type]?.(s, m) ?? s, node.text ?? "");
    case "paragraph": return kids();
    case "heading": return `${"#".repeat(a.level ?? 2)} ${kids()}`;
    case "hardBreak": return "  \n";
    case "rule": return "---";
    case "codeBlock": return `\`\`\`${a.language ?? ""}\n${kids()}\n\`\`\``;
    case "blockquote": case "panel": return kids("\n\n").split("\n").map((l) => `> ${l}`).join("\n");
    case "bulletList": case "orderedList": case "taskList": case "decisionList":
      return (node.content ?? []).map((n, i) => {
        const mark = node.type === "orderedList" ? `${(a.order ?? 1) + i}. ` : n.type === "taskItem" ? `- [${n.attrs?.state === "DONE" ? "x" : " "}] ` : "- ";
        if (/List$/.test(n.type)) return markdown(n, depth + 1).replace(/^/gm, "  ");
        const inline = /Item$/.test(n.type) && n.type !== "listItem";
        const body = (n.content ?? []).map((c) => markdown(c, depth + 1)).join(inline ? "" : "\n");
        return mark + body.replace(/\n/g, `\n${" ".repeat(node.type === "orderedList" ? 3 : 2)}`);
      }).join("\n");
    case "mention": return a.text ?? "@someone";
    case "emoji": return a.text ?? a.shortName ?? "";
    case "status": return `\`${a.text ?? ""}\``;
    case "date": return new Date(Number(a.timestamp)).toLocaleDateString();
    case "inlineCard": case "blockCard": case "embedCard": return a.url ? `[${a.url.replace(/^https?:\/\//, "")}](${a.url})` : "";
    case "media": case "mediaInline": return `*(attachment${a.alt ? `: ${a.alt}` : ""})*`;
    case "expand": case "nestedExpand": return `**${a.title ?? ""}**\n\n${kids("\n\n")}`;
    case "table": {
      const rows = (node.content ?? []).map((r) => (r.content ?? []).map((c) => (c.content ?? []).map((n) => markdown(n)).join(" ").replace(/\n+/g, " ").replace(/\|/g, "\\|")));
      if (!rows.length) return "";
      return [rows[0], rows[0].map(() => "---"), ...rows.slice(1)].map((r) => `| ${r.join(" | ")} |`).join("\n");
    }
    default: return kids(["doc", "mediaSingle", "mediaGroup", "layoutSection", "layoutColumn"].includes(node.type) ? "\n\n" : "");
  }
}
