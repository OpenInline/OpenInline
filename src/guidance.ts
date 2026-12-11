import type { Gap, Snippet } from "./fim";

export interface Guidance {
  convention?: string;
  example?: string;
  instruction?: string;
}

export function validateGuidance(text: string) {
  // JSON Schema counts Unicode code points. Bound the work for pasted input.
  if (text.length > 480 || [...text].length > 240) return "Keep this to 240 characters or fewer.";
  if (
    /[\x00-\x1f\x7f\u2028\u2029]|<\||<fim_|<file_sep>|<\/s>|<\[fim-|<\[(?:begin|end)▁of▁sentence\]>|--!?>|<!--/i.test(
      text,
    )
  )
    return "Use one line without model markers or HTML comment delimiters.";
}

// Modify only the prompt. Stopping and suffix matching use the real editor buffer.
export function guidedInput(
  gap: Gap,
  snippets: Snippet[],
  language: "go" | "markdown",
  input: Guidance,
  template: import("./fim").Template | "responses" = "qwen",
) {
  const markdown = language === "markdown";
  const { convention, example, instruction } = input;
  for (const text of [convention, example, instruction]) {
    if (text && validateGuidance(text)) throw Error("Invalid guidance");
  }
  const note = (s: string) => (markdown ? "<!-- " + s + " -->\n" : "// " + s + "\n");
  const separateExample = template === "qwen" || template === "responses";
  const prefix =
    (markdown && example && !separateExample ? note("Example: " + example) : "") +
    (convention ? note(convention) : "") +
    (instruction ? note(instruction) : "");
  return {
    gap: { left: prefix + gap.left, right: gap.right },
    snippets:
      markdown && example && separateExample
        ? [...snippets, { name: "previous.md", text: example }]
        : snippets,
  };
}
