// Synthetic sibling declarations only. Preserve the original eight groups
// separately from the follow-up controls so their denominators stay fixed.
const assert = require("node:assert/strict");
const { selectors } = require("../preview-0.8/live.cjs");
const { selectorHint } = require("../../out/goContext");
const { relatedSource, receiverAtEnd } = require("../../out/scope");
const { promptFor, windowFor } = require("../../out/fim");

const groups = [
  "getter",
  "argument",
  "prefix",
  "recent",
  "interface",
  "related",
  "distractor",
  "field",
];
const controls = ["misleading", "exact", "longer"];
const modes = ["definitions", "getters", "expanded"];

function fixture(group, index) {
  const [type, hint, name, other, result] = selectors[index];
  const keyed = ["argument", "prefix", "recent", "misleading", "longer"].includes(group);
  const parameter = keyed ? "key string" : "";
  const argument = keyed ? "key" : "";
  const earlier = (member) =>
    `func Earlier(v ${type}, key string) ${result} { return v.${member}(key) }\n\n`;
  const method = (member, arg) =>
    `func (v ${type}) ${member}(${arg}) ${result} { panic("body-marker") }`;

  let fields = ["Key int", "Code int"];
  let additional = "";
  let prior = "";
  let prefix = "";
  let methods = [];
  let answer = name;

  switch (group) {
    case "interface":
      fields = ["Provider Reader", "Code int"];
      additional = `type Reader interface {\n\t${name}() ${result}\n\t${other}() ${result}\n}`;
      answer = "Provider." + name + "()";
      break;
    case "related":
      fields = ["Details Record", "Code int"];
      additional = `type Record struct {\n\t${other} ${result}\n\t${name} ${result}\n}`;
      answer = "Details." + name;
      break;
    case "field":
    case "distractor":
      fields = [name + " " + result, other + " " + result].sort();
      if (group === "distractor") {
        methods = ["String", "ID", "Get" + name, "Read" + other].map((m) => method(m, ""));
        prior = `func Previous(v ${type}) ${result} { return v.Get${name}() }\n\n`;
      }
      break;
    case "exact":
    case "longer": {
      // Keep the same crowded list for both tasks. Check the cost of
      // preferring the complete name when the user needs a longer one.
      prefix = name;
      const suffixes = ["OrDefault", "Raw", "Cached", "At"];
      suffixes.splice(index % 4, 0, "ForKey");
      methods = suffixes.map((suffix) =>
        method(name + suffix, suffix === "ForKey" ? "key string" : ""),
      );
      methods.push(method(name, ""));
      answer = keyed ? "ForKey(key)" : "()";
      break;
    }
    default: {
      let names = [name, other].sort();
      if (index % 2) names.reverse();
      const fillers = ["ID", "KeyFor", "Other", "Value", "Version"];
      if (group === "prefix" || group === "recent") names = [...fillers, other, name];
      if (group === "prefix") prefix = name.slice(0, 2);
      if (group === "recent") prior = earlier(name);
      if (group === "misleading") {
        names = [other, name, ...fillers];
        prior = earlier(other);
      }
      methods = names.map((member) => method(member, parameter));
      answer = name.slice(prefix.length) + "(" + argument + ")";
    }
  }

  if (index % 2 === 0) fields.reverse();
  const sibling = [
    "package sample",
    "",
    `type ${type} struct {\n\t${fields.join("\n\t")}\n}`,
    "// unrelated helpers\n".repeat(125),
    additional,
    ...methods,
  ].join("\n");
  const left = `package sample\n\n${prior}// Read returns the ${hint}${keyed ? " for key" : ""}.\nfunc Read(v ${type}${keyed ? ", key string" : ""}) ${result} {\n\treturn v.${prefix}`;
  return { id: group + "-" + index, group, left, right: "\n}\n", sibling, answer };
}

function* trials() {
  for (const [groupIndex, group] of [...groups, ...controls].entries()) {
    for (let i = 0; i < selectors.length; i++) {
      const row = fixture(group, i);
      const hint = selectorHint(row.left, receiverAtEnd(row.left));
      const gap = windowFor(row, "responsive", 0, 0, undefined, "go");
      const crowded = group === "exact" || group === "longer";
      const order = crowded ? [...modes, "prefixOnly"] : modes;
      // Give each mode the first turn equally often within each group.
      for (let turn = 0; turn < order.length; turn++) {
        const mode = order[(i + groupIndex + turn) % order.length];
        // Every crowded candidate starts with the same stem. Shortening
        // only the ranking hint recreates the previous tied priority while
        // preserving the full cursor text in the prompt.
        let selection;
        if (mode === "expanded") selection = hint;
        if (mode === "prefixOnly") selection = { ...hint, prefix: hint.prefix.slice(0, -1) };
        const snippet = relatedSource("types.go", row.sibling, 2, mode === "getters", selection);
        assert.ok(snippet && !snippet.text.includes("body-marker"));
        assert.ok(Buffer.byteLength(snippet.text) <= 3072);
        yield { ...row, mode, gap, prompt: promptFor(gap, "qwen", [snippet], "handlers.go") };
      }
    }
  }
}

module.exports = { trials, groups, controls, modes };
