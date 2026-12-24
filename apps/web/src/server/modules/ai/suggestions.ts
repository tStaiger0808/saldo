/** Follow-up questions the model adds at the end of its answer; the chat shows them as buttons. */
const TAG = "vorschlaege";
const BLOCK = new RegExp(`<${TAG}>([\\s\\S]*?)(?:</${TAG}>|$)`, "gi");
const MAX_SUGGESTIONS = 3;
const MAX_LENGTH = 120;

export const SUGGESTION_PROMPT =
  ` Beende jede Antwort mit 2 bis ${MAX_SUGGESTIONS} naheliegenden nächsten Fragen oder Aufträgen der Person an dich, passend zur Antwort und mit ` +
  "deinen Mitteln beantwortbar, als letzten Block genau so, eine je Zeile, je höchstens 80 Zeichen, ohne Markdown: " +
  `<${TAG}>\nerste Frage\nzweite Frage\n</${TAG}>. Die App zeigt sie als Schaltflächen; erwähne sie im Text nicht.`;

/** Splits the block off the answer; a cut-off or missing one never leaves its tag in the text. */
export function splitSuggestions(answer: string): { reply: string; suggestions: string[] } {
  const lines = [...answer.matchAll(BLOCK)]
    .flatMap((match) => (match[1] ?? "").split("\n"))
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").trim())
    .filter((line) => line !== "" && line.length <= MAX_LENGTH && !line.includes("<"));
  return { reply: answer.replace(BLOCK, "").trim(), suggestions: [...new Set(lines)].slice(0, MAX_SUGGESTIONS) };
}
