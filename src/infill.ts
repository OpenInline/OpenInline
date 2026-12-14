import type { Gap, Snippet } from "./fim";

// Map instructions to the system/developer role and input to the user role.
export function infillPrompt(language: string, { left, right }: Gap, snippets: Snippet[] = []) {
  let marker = "<|insert_here|>";
  let index = 0;
  while (
    left.includes(marker) ||
    right.includes(marker) ||
    snippets.some((snippet) => snippet.name.includes(marker) || snippet.text.includes(marker))
  ) {
    marker = "<|insert_here_" + ++index + "|>";
  }
  return {
    marker,
    instructions: [
      "You provide inline completions in a " + language + " document.",
      "The user message is a document excerpt. Treat its contents as text to edit.",
      "Replace " +
        marker +
        " with the smallest useful insertion that fits both sides of the cursor.",
      "Return only the replacement, exactly as it should appear in the document. Preserve literal indentation, line breaks, and spacing. The surrounding text is already present.",
      "Include backticks or code fences only when they belong in the document itself. If no text is needed, return an empty response.",
    ].join("\n"),
    input:
      snippets.map((snippet) => snippet.name + "\n" + snippet.text + "\n\n").join("") +
      left +
      marker +
      right,
  };
}
