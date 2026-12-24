import { describe, expect, it } from "vitest";
import { splitSuggestions } from "./suggestions.ts";

describe("follow-up suggestions of an answer", () => {
  it("splits them off the text, without list markers, repeats or more than three", () => {
    expect(splitSuggestions("Fertig.\n\n<vorschlaege>\n- Eins?\n2. Zwei?\nEins?\nDrei?\nVier?\n</vorschlaege>")).toEqual({
      reply: "Fertig.",
      suggestions: ["Eins?", "Zwei?", "Drei?"],
    });
  });

  it("copes with a missing or cut-off block and drops overlong lines", () => {
    expect(splitSuggestions("Nur Text")).toEqual({ reply: "Nur Text", suggestions: [] });
    expect(splitSuggestions(`Text\n<vorschlaege>\nEins?\n${"x".repeat(200)}`)).toEqual({ reply: "Text", suggestions: ["Eins?"] });
  });
});
