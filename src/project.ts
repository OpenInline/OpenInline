import { constants } from "node:fs";
import { lstat, open } from "node:fs/promises";
import { join } from "node:path";
import { guidanceLanguages } from "./languages";
import { validateGuidance, type Guidance } from "./guidance";

export const projectFile = ".openinline.json";
const limit = 8192;
type Project = Pick<Guidance, "convention" | "example">;

function object(value: unknown, allowed: string[]): asserts value is Record<string, unknown> {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).some((key) => !allowed.includes(key))
  ) {
    throw Error("Invalid project guidance");
  }
}

// Construct a fresh allowlisted object. A project cannot set an endpoint,
// request extra files or supply the one-time instruction.
export function parseProject(text: string, language: string): Project {
  const root: unknown = JSON.parse(text);
  object(root, guidanceLanguages);
  const result: Project = {};
  for (const lang of guidanceLanguages) {
    const section = root[lang];
    if (section === undefined) continue;
    object(section, lang === "markdown" ? ["convention", "example"] : ["convention"]);
    for (const key of ["convention", "example"] as const) {
      const value = section[key];
      if (value === undefined) continue;
      if (typeof value !== "string" || !value.trim() || validateGuidance(value)) {
        throw Error("Invalid project guidance");
      }
      if (lang === language) result[key] = value.trim();
    }
  }
  return result;
}

// Only read the saved file at the workspace root, never a parent or a link.
// Bound the read itself in case a concurrent writer grows the file.
export async function readProject(root: string, language: string): Promise<Project> {
  const path = join(root, projectFile);
  const before = await lstat(path).catch((err: NodeJS.ErrnoException) => {
    if (err.code !== "ENOENT") throw err;
  });
  if (!before) return {};
  if (!before.isFile() || before.nlink !== 1 || before.size > limit) {
    throw Error("Unsafe project file");
  }
  const file = await open(
    path,
    constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0),
  );
  try {
    const meta = await file.stat();
    if (
      !meta.isFile() ||
      meta.dev !== before.dev ||
      meta.ino !== before.ino ||
      meta.nlink !== 1 ||
      meta.size > limit
    ) {
      throw Error("Unsafe project file");
    }
    const bytes = Buffer.alloc(limit + 1);
    let count = 0;
    while (count <= limit) {
      const { bytesRead } = await file.read(bytes, count, bytes.length - count, null);
      if (!bytesRead) break;
      count += bytesRead;
    }
    if (count > limit || count !== meta.size) throw Error("Project file changed");
    return parseProject(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, count)),
      language,
    );
  } finally {
    await file.close();
  }
}
