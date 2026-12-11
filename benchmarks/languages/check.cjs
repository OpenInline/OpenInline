// Only run the checked-in reference programs. The model runner never executes suggestions.
const { execFileSync } = require("node:child_process");
const { mkdtempSync, writeFileSync, rmSync } = require("node:fs");
const { dirname, join } = require("node:path");
const { tmpdir } = require("node:os");
const assert = require("node:assert/strict");

// TypeScript 7 exposes its package manifest but no longer exports the bin/tsc subpath.
const manifest = require.resolve("typescript/package.json");
const compiler = join(dirname(manifest), require(manifest).bin.tsc);

function check(language, example) {
  const { source, answer, check } = example;
  assert.equal(source.split("<gap>").length, 2);
  const code = source.replace("<gap>", () => answer);
  const dir = mkdtempSync(join(tmpdir(), "openinline-case-"));
  const write = (name, value) => writeFileSync(join(dir, name), value);
  const run = (cmd, ...args) =>
    execFileSync(cmd, args, { cwd: dir, stdio: "pipe", timeout: 15000 });
  try {
    if (language === "java") {
      const end = code.lastIndexOf("}");
      write(
        "Demo.java",
        code.slice(0, end) +
          "\nstatic boolean verify() { return " +
          check +
          "; }\n}\n" +
          "class Test { public static void main(String[] args) { if (!Demo.verify()) throw new AssertionError(); } }\n",
      );
      run("javac", "-proc:none", "Demo.java");
      run("java", "-cp", ".", "Test");
    } else if (language === "python") {
      write("demo.py", code + "\nif not (" + check + "):\n    raise AssertionError()\n");
      run(process.env.PYTHON || "python3", "-I", "demo.py");
    } else {
      const test = code + "\nif (!(" + check + ")) throw new Error('Incorrect result');\n";
      if (language === "typescript") {
        write("demo.ts", "export {};\n" + test);
        run(
          process.execPath,
          compiler,
          "--strict",
          "--skipLibCheck",
          "--target",
          "ES2022",
          "--module",
          "commonjs",
          "demo.ts",
        );
      } else {
        write("demo.js", test);
      }
      run(process.execPath, "demo.js");
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

for (const language of ["typescript", "nodejs", "python", "java"]) {
  const cases = [
    ...require("./" + language + ".json"),
    ...require("./expanded.json")
      .filter((c) => c.lang === language)
      .map((c) => ({ ...c, id: "expanded-" + c.id })),
    ...require("./validation.json")
      .filter((c) => c.lang === language)
      .map((c) => ({ ...c, id: "validation-" + c.id })),
    ...require("./holdout.json")
      .filter((c) => c.lang === language)
      .map((c) => ({ ...c, id: "extra-" + c.id })),
  ];
  assert.equal(new Set(cases.map((c) => c.id)).size, cases.length);
  for (const sample of cases) {
    try {
      check(language, sample);
    } catch (e) {
      console.error(language, sample.id, e.stderr?.toString() || e.stdout?.toString() || e.message);
      process.exitCode = 1;
    }
  }
  console.log(language, cases.length, "reference programs checked");
}
