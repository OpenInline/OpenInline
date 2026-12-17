const { test } = require("node:test");
const assert = require("node:assert/strict");
const { mkdir, mkdtemp, rm, writeFile } = require("node:fs/promises");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { load } = require("./load-module.cjs");
const { allowedGoType, structMethods } = require("../out/goMethods");

const kind = { Method: 1, Field: 4 };
const { unmatchedMember } = load("members", { vscode: { CompletionItemKind: kind } });
const list = {
  isIncomplete: true,
  items: ["Scan", "Text", "Err().Error"].map((label) => ({ kind: kind.Method, label: { label } })),
};
const declaration = "type Scanner struct { // size=64\n\tOnError func(error)\n}";
const signatures = [
  "func (s *Scanner) Scan() bool",
  "func (s Scanner) Text() string",
  "func (*Scanner) Err() error",
];
const fence = String.fromCharCode(96).repeat(3);
const block = (s) => fence + "go\n" + s + "\n" + fence;
const hover = (type = declaration, methods = signatures) =>
  block(type) + "\n\n---\n\nScanner documentation.\n\n" + block(methods.join("\n"));

test("incomplete lists need independent evidence and preserve methods and callable fields", () => {
  const methods = structMethods(hover().replaceAll("\n", "\r\n"));
  const blocked = (text, items = list.items) =>
    unmatchedMember("scanner.", text, { ...list, items }, methods);
  assert.equal(blocked("ReadSlice()"), true);
  assert.equal(blocked("Scan()"), false);
  assert.equal(blocked("Err()"), false);
  assert.equal(blocked("OnError(err)"), false);
  assert.equal(blocked("Other()", [...list.items, { kind: kind.Method, label: "Other" }]), false);
  assert.equal(blocked("ReadSlice()", [list.items[0], list.items[0], list.items[2]]), false);
  assert.equal(
    blocked("ReadSlice()", [list.items[0], { kind: kind.Method, label: "Mismatch" }]),
    false,
  );
  assert.equal(blocked("ReadSlice()", [list.items[0], { kind: kind.Field, label: "Text" }]), false);
  assert.equal(unmatchedMember("scanner.Re", "adSlice()", list, methods), false);
});

test("ambiguous, incomplete and unsupported Go hovers are not negative evidence", () => {
  for (const text of [
    hover("type Scanner interface { Scan() bool }"),
    hover("type Scanner[T any] struct {}"),
    hover("type Scanner struct {\n\t*Reader\n}"),
    hover("type Scanner struct {\n\t...\n}"),
    hover("type Scanner struct {\n\tmissing string"),
    hover("type Scanner struct {}", [...signatures, "func (s Other) Read()"]),
    hover("type Scanner struct {}", [...signatures, "..."]),
    hover() + "\n\n" + block("func (s Scanner) Other()"),
    hover().slice(0, -2),
    "Documentation only\n" + hover(),
    "x".repeat(65537),
  ])
    assert.equal(structMethods(text), undefined);
});

test("type hover targets stay inside the project or a Go source tree", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "openinline-types-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const project = join(root, "project");
  async function seed(folder) {
    await mkdir(folder, { recursive: true });
    const file = join(folder, "type.go");
    await writeFile(file, "package demo\n");
    return file;
  }
  assert.ok(await allowedGoType(project, await seed(project)));
  assert.ok(!(await allowedGoType(project, await seed(join(project, "vendor")))));
  assert.ok(!(await allowedGoType(project, await seed(join(root, "other")))));
  const external = await seed(join(root, "sdk", "src", "bufio"));
  assert.ok(!(await allowedGoType(project, external)));
  await mkdir(join(root, "sdk", "api"));
  await writeFile(join(root, "sdk", "api", "go1.txt"), "");
  assert.ok(await allowedGoType(project, external));
  assert.ok(!(await allowedGoType(project, await seed(join(root, "sdk", "src", "vendor")))));
});

test("hover lookup respects exclusions, changes, target ambiguity and temporary document lifetime", async (t) => {
  for (const scenario of [
    "temporary",
    "already open",
    "excluded",
    "ambiguous",
    "changed",
    "late",
    "error",
  ]) {
    await t.test(scenario, async () => {
      const doc = { version: 1 };
      const target = { uri: "scanner.go", range: { start: {} } };
      const pos = {
        translate: (_line, by) => {
          assert.equal(by, -8);
          return {};
        },
      };
      const gate = Promise.withResolvers();
      let hovers = 0;
      const { MemberCheck } = load("members", {
        vscode: {
          CompletionItemKind: kind,
          workspace: { textDocuments: scenario === "already open" ? [target] : [] },
          commands: {
            async executeCommand(command) {
              if (command === "vscode.executeCompletionItemProvider") return list;
              if (command === "vscode.executeTypeDefinitionProvider") {
                if (scenario === "changed") doc.version++;
                if (scenario === "ambiguous") return [target, target];
                if (scenario === "late") await gate.promise;
                return [target];
              }
              if (command === "vscode.executeHoverProvider") {
                hovers++;
                observed = members.temporaryDocument(target);
                dirty = members.temporaryDocument({ ...target, isDirty: true });
                if (scenario === "error") throw Error("unavailable");
                return [{ contents: [{ value: hover() }] }];
              }
            },
          },
        },
      });
      const members = new MemberCheck();
      let observed, dirty;
      const check = members.start(
        doc,
        pos,
        "scanner.",
        scenario === "late" ? 5 : 200,
        async () => scenario !== "excluded",
      );
      const blocked = await check("ReadSlice()");
      gate.resolve();
      await Promise.resolve();
      assert.equal(blocked, ["temporary", "already open"].includes(scenario));
      const expected = ["temporary", "already open", "error"].includes(scenario);
      assert.equal(hovers, Number(expected));
      if (expected) {
        assert.equal(observed, scenario !== "already open");
        assert.equal(dirty, false);
      }
      assert.equal(members.temporaryDocument(target), false);
    });
  }
});
