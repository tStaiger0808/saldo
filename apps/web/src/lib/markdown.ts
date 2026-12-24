/** The Markdown AI answers use. Everything stays text: no HTML, no clickable links, nothing is executed. */
export type MdBlock =
  | { type: "p"; lines: string[] }
  | { type: "h"; text: string }
  | { type: "ul"; items: MdItem[] }
  | { type: "ol"; start: number; items: MdItem[] }
  | { type: "quote"; blocks: MdBlock[] }
  | { type: "code"; text: string }
  | { type: "table"; head: string[]; align: MdAlign[]; rows: string[][] }
  | { type: "hr" };

export type MdItem = { text: string; blocks: MdBlock[] };
export type MdAlign = "left" | "center" | "right";

export type MdInline =
  | { type: "text"; text: string }
  | { type: "code"; text: string }
  | { type: "strong" | "em" | "del"; children: MdInline[] }
  | { type: "br" };

const FENCE = /^\s*```/;
const HEADING = /^\s*#{1,6}\s+(.*?)(?:\s+#+)?\s*$/;
const RULE = /^\s*([-*_])(?:\s*\1){2,}\s*$/;
const QUOTE = /^\s*(?:>\s?)+/;
const ITEM = /^(\s*)(?:[-*•]|(\d{1,9})[.)])\s+(.*)$/;
const DELIMITER = /^:?-+:?$/;
const NUMERIC = /^[*\s]*[−+-]?\s*\d[\d.,'\s]*(?:€|EUR|%)?[*\s]*$/;

const startsBlock = (line: string) => FENCE.test(line) || HEADING.test(line) || RULE.test(line) || QUOTE.test(line) || ITEM.test(line);

const indentOf = (line: string) => line.length - line.trimStart().length;

function tableCells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/(?<!\\)\|$/, "")
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replaceAll("\\|", "|"));
}

function startsTable(line: string, next: string): boolean {
  if (!line.includes("|") || !next.includes("|")) return false;
  const delimiters = tableCells(next);
  return delimiters.every((cell) => DELIMITER.test(cell)) && delimiters.length === tableCells(line).length;
}

/** The answer's own alignment wins; without one, columns of only amounts or numbers go right. */
function columnAlign(delimiter: string, cells: string[]): MdAlign {
  if (delimiter.endsWith(":")) return delimiter.startsWith(":") ? "center" : "right";
  if (delimiter.startsWith(":")) return "left";
  const filled = cells.filter(Boolean);
  return filled.length > 0 && filled.every((cell) => NUMERIC.test(cell)) ? "right" : "left";
}

/** An item's own lines join its text; the first nested block and everything after it become its blocks. */
function listItem(first: string, body: string[]): MdItem {
  let own = 0;
  while (own < body.length && body[own]?.trim() && !startsBlock(body[own] ?? "") && !startsTable(body[own] ?? "", body[own + 1] ?? ""))
    own += 1;
  const nested = body.slice(own);
  const indent = Math.min(...nested.filter((line) => line.trim()).map(indentOf));
  return {
    text: [first, ...body.slice(0, own)].map((line) => line.trim()).join(" "),
    blocks: parseBlocks(nested.map((line) => line.slice(indent)).join("\n")),
  };
}

function readList(lines: string[], from: number): { block: MdBlock; next: number } {
  const [, indent = "", number] = ITEM.exec(lines[from] ?? "") ?? [];
  const base = indent.length;
  const ordered = number !== undefined;
  const items: MdItem[] = [];
  let i = from;
  while (i < lines.length) {
    const item = ITEM.exec(lines[i] ?? "");
    if (!item || (item[2] !== undefined) !== ordered || RULE.test(lines[i] ?? "")) break;
    const body: string[] = [];
    i += 1;
    while (i < lines.length) {
      const line = lines[i] ?? "";
      if (line.trim() && indentOf(line) < base + 2) break;
      body.push(line);
      i += 1;
    }
    items.push(listItem(item[3] ?? "", body));
  }
  return { block: ordered ? { type: "ol", start: Number(number), items } : { type: "ul", items }, next: i };
}

export function parseBlocks(source: string): MdBlock[] {
  const lines = source.replace(/\r\n?/g, "\n").replaceAll("\t", "    ").split("\n");
  const blocks: MdBlock[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? "";
    if (!line.trim()) {
      i += 1;
      continue;
    }
    if (FENCE.test(line)) {
      const body: string[] = [];
      i += 1;
      while (i < lines.length && !FENCE.test(lines[i] ?? "")) body.push(lines[i++] ?? "");
      i += 1;
      blocks.push({ type: "code", text: body.join("\n") });
      continue;
    }
    if (startsTable(line, lines[i + 1] ?? "")) {
      const head = tableCells(line);
      const delimiters = tableCells(lines[i + 1] ?? "");
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && (lines[i] ?? "").includes("|")) {
        const cells = tableCells(lines[i++] ?? "");
        rows.push(head.map((_, column) => cells[column] ?? ""));
      }
      const align = delimiters.map((delimiter, column) =>
        columnAlign(
          delimiter,
          rows.map((row) => row[column] ?? ""),
        ),
      );
      blocks.push({ type: "table", head, align, rows });
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      blocks.push({ type: "h", text: heading[1] ?? "" });
      i += 1;
      continue;
    }
    if (RULE.test(line)) {
      blocks.push({ type: "hr" });
      i += 1;
      continue;
    }
    if (QUOTE.test(line)) {
      const quoted: string[] = [];
      while (i < lines.length && QUOTE.test(lines[i] ?? "")) quoted.push((lines[i++] ?? "").replace(QUOTE, ""));
      blocks.push({ type: "quote", blocks: parseBlocks(quoted.join("\n")) });
      continue;
    }
    if (ITEM.test(line)) {
      const { block, next } = readList(lines, i);
      blocks.push(block);
      i = next;
      continue;
    }
    const paragraph: string[] = [];
    while (i < lines.length && (lines[i] ?? "").trim() && !startsBlock(lines[i] ?? "") && !startsTable(lines[i] ?? "", lines[i + 1] ?? ""))
      paragraph.push((lines[i++] ?? "").trim());
    blocks.push({ type: "p", lines: paragraph });
  }
  return blocks;
}

// Underscores only count around whole words: inside references and IDs they are ordinary characters.
const INLINE = new RegExp(
  [
    /\\(?<escaped>[!-/:-@[-`{-~])/,
    /`(?<code>[^`\n]+)`/,
    /(?<br><br\s*\/?>)/,
    /\*\*\*(?=\S)(?<both>[^*\n]+)(?<=\S)\*\*\*/,
    /\*\*(?=\S)(?<strong>[^\n]+?)(?<=\S)\*\*(?!\*)/,
    /(?<![p{L}p{N}_])__(?=\S)(?<strong2>[^\n]+?)(?<=\S)__(?![p{L}p{N}_])/,
    /\*(?=[^\s*])(?<em>(?:[^*\n]|\*\*[^*\n]+\*\*)+)(?<=\S)\*(?!\*)/,
    /(?<![p{L}p{N}_])_(?=[^\s_])(?<em2>[^_\n]+)(?<=\S)_(?![p{L}p{N}_])/,
    /~~(?=\S)(?<del>[^\n]+?)(?<=\S)~~/,
    /!?\[(?<label>[^\]\n]+)\]\((?<url>[^()\s]+)(?:\s+"[^"\n]*")?\)/,
  ]
    .map((part) => part.source)
    .join("|"),
  "gu",
);

export function parseInline(text: string): MdInline[] {
  const parts: MdInline[] = [];
  // Neighbouring text is joined, so an amount never falls apart and escapes the masking of hidden amounts.
  const addText = (value: string) => {
    const last = parts.at(-1);
    if (last?.type === "text") last.text += value;
    else if (value) parts.push({ type: "text", text: value });
  };
  let end = 0;
  for (const match of text.matchAll(INLINE)) {
    const g = match.groups ?? {};
    addText(text.slice(end, match.index));
    end = match.index + match[0].length;
    const strong = g.strong ?? g.strong2;
    const em = g.em ?? g.em2;
    if (g.escaped) addText(g.escaped);
    else if (g.code) parts.push({ type: "code", text: g.code });
    else if (g.br) parts.push({ type: "br" });
    else if (g.both) parts.push({ type: "strong", children: [{ type: "em", children: parseInline(g.both) }] });
    else if (strong) parts.push({ type: "strong", children: parseInline(strong) });
    else if (em) parts.push({ type: "em", children: parseInline(em) });
    else if (g.del) parts.push({ type: "del", children: parseInline(g.del) });
    else if (g.label) addText(g.label === g.url ? g.label : `${g.label} (${g.url})`);
  }
  addText(text.slice(end));
  return parts;
}
