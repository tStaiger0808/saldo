import { describe, expect, it } from "vitest";
import { type MdBlock, parseBlocks, parseInline } from "./markdown.ts";

const item = (text: string, blocks: MdBlock[] = []) => ({ text, blocks });
const plain = (text: string) => ({ type: "text", text });

describe("AI answer formatting", () => {
  it("splits paragraphs, headings, lists and code", () => {
    const text =
      "## Ergebnis\nDie größte Buchung:\n\n- **649,59 €** an Staiger\n- 330,00 €\n  (Nebenkosten)\n\n1. eins\n2. zwei\n\n```\nraw *x*\n```";
    expect(parseBlocks(text)).toEqual([
      { type: "h", text: "Ergebnis" },
      { type: "p", lines: ["Die größte Buchung:"] },
      { type: "ul", items: [item("**649,59 €** an Staiger"), item("330,00 € (Nebenkosten)")] },
      { type: "ol", start: 1, items: [item("eins"), item("zwei")] },
      { type: "code", text: "raw *x*" },
    ]);
  });

  it("reads a table right below a line of text and aligns amounts right", () => {
    const text =
      "Überblick 01.10.–24.12.2026\n| | Betrag |\n|---|---|\n| Eingänge | 15.991,00 € |\n| Differenz | **−2.128,86 €** |\n\nEnde";
    expect(parseBlocks(text)).toEqual([
      { type: "p", lines: ["Überblick 01.10.–24.12.2026"] },
      {
        type: "table",
        head: ["", "Betrag"],
        align: ["left", "right"],
        rows: [
          ["Eingänge", "15.991,00 €"],
          ["Differenz", "**−2.128,86 €**"],
        ],
      },
      { type: "p", lines: ["Ende"] },
    ]);
  });

  it("keeps the given alignment, evens out rows and leaves pipes without a delimiter row as text", () => {
    expect(parseBlocks("a | b | c\n:-- | :-: | --:\n1 | x \\| y\n1 | 2 | 3 | 4")).toEqual([
      {
        type: "table",
        head: ["a", "b", "c"],
        align: ["left", "center", "right"],
        rows: [
          ["1", "x | y", ""],
          ["1", "2", "3"],
        ],
      },
    ]);
    expect(parseBlocks("a | b\nc | d")).toEqual([{ type: "p", lines: ["a | b", "c | d"] }]);
  });

  it("marks bold, italic and code but leaves underscores and HTML as text", () => {
    expect(parseInline("**„Ohne Kategorie“ mit 1.337,54 €** – *ca.* `x` IBAN_DE <b>")).toEqual([
      { type: "strong", children: [plain("„Ohne Kategorie“ mit 1.337,54 €")] },
      { type: "text", text: " – " },
      { type: "em", children: [plain("ca.")] },
      { type: "text", text: " " },
      { type: "code", text: "x" },
      { type: "text", text: " IBAN_DE <b>" },
    ]);
  });

  it("nests lists and keeps numbering across blank lines", () => {
    expect(parseBlocks("1. Wohnen\n   - Miete\n   - Strom\n\n2. Essen\n\nEnde")).toEqual([
      {
        type: "ol",
        start: 1,
        items: [item("Wohnen", [{ type: "ul", items: [item("Miete"), item("Strom")] }]), item("Essen")],
      },
      { type: "p", lines: ["Ende"] },
    ]);
  });

  it("reads quotes and rules", () => {
    expect(parseBlocks("> Hinweis\n> - eins\n\n---\n* * *")).toEqual([
      {
        type: "quote",
        blocks: [
          { type: "p", lines: ["Hinweis"] },
          { type: "ul", items: [item("eins")] },
        ],
      },
      { type: "hr" },
      { type: "hr" },
    ]);
  });

  it("nests emphasis and reads underscores around words, strikethrough and line breaks", () => {
    expect(parseInline("***beides*** **fett *und kursiv*** _kursiv_ ~~alt~~<br>neu")).toEqual([
      { type: "strong", children: [{ type: "em", children: [plain("beides")] }] },
      plain(" "),
      { type: "strong", children: [plain("fett "), { type: "em", children: [plain("und kursiv")] }] },
      plain(" "),
      { type: "em", children: [plain("kursiv")] },
      plain(" "),
      { type: "del", children: [plain("alt")] },
      { type: "br" },
      plain("neu"),
    ]);
    expect(parseInline("5 * 3 * 2")).toEqual([plain("5 * 3 * 2")]);
  });

  it("keeps an amount in one piece and shows links as text", () => {
    expect(parseInline("1\\.000,00 € [Bank](https://example.org)")).toEqual([plain("1.000,00 € Bank (https://example.org)")]);
  });
});
