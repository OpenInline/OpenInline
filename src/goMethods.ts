import { stat } from "node:fs/promises";
import { isAbsolute, join, relative, sep } from "node:path";
import { inside, permitted } from "./scope";

// The language provider can point into Go's own source tree. Restrict this
// lookup to eligible project files or a Go installation, never module caches
// or arbitrary definition targets. No hover text enters the completion prompt.
export async function allowedGoType(workspace: string, file: string) {
  const local = relative(workspace, file);
  if (!isAbsolute(local) && !local.startsWith(".." + sep)) return permitted(workspace, file);
  const index = file.lastIndexOf(sep + "src" + sep);
  if (index <= 0) return false;
  const root = file.slice(0, index);
  const source = join(root, "src");
  if (!inside(source, file)) return false;
  try {
    const marker = await stat(join(root, "api", "go1.txt"));
    return marker.isFile() && (await permitted(source, file));
  } catch {
    return false;
  }
}

// gopls marks even an unfiltered list incomplete when deep or fuzzy
// completion is on. Its type hover separately lists the methods of a struct.
// Accept only an unambiguous signature block, never examples in prose.
export function structMethods(markdown: string) {
  if (markdown.length > 65_536) return;
  const blocks = [
    ...markdown
      .trim()
      .replace(/\r\n/g, "\n")
      .matchAll(/^\x60{3}go\n([\s\S]*?)\n\x60{3}$/gm),
  ];
  if (blocks.length !== 2 || blocks[0]!.index !== 0) return;
  const declaration = blocks[0]![1]!;
  const type = /^type (\w+) struct *\{/.exec(declaration)?.[1];
  if (!type || !declaration.endsWith("}")) return;

  // Embedded fields may promote callable fields. A partial or unfamiliar
  // declaration is not sufficient evidence to hide an offer.
  const fields = new Set<string>();
  for (const row of declaration.slice(declaration.indexOf("{") + 1, -1).split("\n")) {
    const line = row.split("//", 1)[0]!.trim();
    if (!line) continue;
    const field = /^(\w+)\s+[^;{}]+$/.exec(line);
    if (!field || line.includes("...")) return;
    fields.add(field[1]!);
  }

  const methods = new Set<string>();
  for (const line of blocks[1]![1]!.split("\n")) {
    const signature = /^func \((?:\w+ )?\*?(\w+)\) (\w+)\(/.exec(line);
    if (!signature || signature[1] !== type) return;
    methods.add(signature[2]!);
  }
  return { methods, fields };
}
