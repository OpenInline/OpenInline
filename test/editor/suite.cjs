const assert = require("node:assert/strict");
const vs = require("vscode");
const { startServer } = require("./server.cjs");
const { config, mark, runScenario } = require("./fixture.cjs");
const { acceptTab, partialAcceptance, cancelOnMove, guardPicker } = require("./acceptance.cjs");
const {
  definitions,
  manualCompletion,
  warmUp,
  debounce,
  diagnostics,
  migration,
  dashboard,
  editorRevisit,
  resumePartial,
} = require("./controls.cjs");
const {
  go,
  markdown,
  additionalLanguages,
  languageModels,
  toggleLanguages,
} = require("./languages.cjs");
const { projectSchema, instructions, anotherModel } = require("./instructions.cjs");
const typing = require("./typing.cjs");

exports.run = async () => {
  const server = await startServer();
  const endpoint = config().inspect("endpoint").globalValue;
  try {
    await config().update("endpoint", server.endpoint, vs.ConfigurationTarget.Global);
    const { publisher, name, version } = require("../../package.json");
    const id = publisher + "." + name;
    const extension = vs.extensions.getExtension(id);
    assert.ok(extension, "Missing installed extension " + id);
    await extension.activate();
    assert.ok(extension.isActive);
    assert.ok(extension.extensionPath.includes(id.toLowerCase() + "-"));

    // Only an explicit replay against an older VSIX may skip newer features.
    const replay =
      process.env.OPENINLINE_EDITOR_BENCH === "1" && extension.packageJSON.version !== version;
    if (!replay) assert.equal(extension.packageJSON.version, version);
    const run = (scenario, settings) => runScenario(extension, server, scenario, settings);
    const manual = { autoTrigger: false };
    await run(acceptTab);
    await run(partialAcceptance, { context: "compact" });
    if (!replay)
      await run(resumePartial, {
        ...manual,
        definitions: false,
        resumePartialCompletions: true,
        crossEditorCache: true,
        streamHandoff: true,
      });
    await run(cancelOnMove, { context: "balanced" });
    await run(definitions, { lookupMs: 200 });
    if (!replay)
      await run(require("./language-context.cjs"), {
        ...manual,
        additionalLanguages: true,
        lookupMs: 200,
      });
    await run(manualCompletion, { ...manual, enabled: true });
    await run(warmUp, manual);
    await run(debounce, { debounceMs: 450 });
    await run(diagnostics, manual);
    await run(dashboard, manual);
    if (!replay) await run(require("./setup.cjs"), manual);
    if (!replay) await run(migration, manual);
    if (!replay)
      await run(editorRevisit, { ...manual, definitions: false, crossEditorCache: true });

    if (process.env.OPENINLINE_EDITOR_BENCH === "1") {
      await run(typing, { ...manual, definitions: false });
    } else {
      // A sibling Go document closing can invalidate the offer between showing
      // it and cycling it. The definitions scenario tests cross-file changes.
      await run(guardPicker, { ...manual, definitions: false, completionCache: false });
    }

    if (!replay) {
      const smart = require("./smart.cjs");
      await run(smart.portions, { ...manual, definitions: false, completionCache: false });
      await run(smart.hybrid, {
        ...manual,
        definitions: false,
        completionCache: false,
        multiline: "multiline",
        partialAcceptance: "acceptFirst",
      });
      await run(smart.otherLanguages, {
        ...manual,
        partialAcceptance: "acceptFirst",
        additionalLanguages: true,
        markdown: true,
      });
      await run(smart.rejected, { autoTrigger: true, definitions: false, completionCache: false });
      await run(smart.fileGoal, manual);
      await run(smart.quiet, { autoTrigger: true, definitions: false });
      const memberSettings = {
        autoTrigger: true,
        goMemberValidation: true,
        definitions: true,
        lookupMs: 200,
      };
      await run(smart.checks, memberSettings);
      await run(smart.incompleteList, memberSettings);
    }
    if (!replay && process.env.OPENINLINE_EDITING === "1") {
      await run(require("./editing.cjs"), {
        ...manual,
        definitions: false,
        completionCache: false,
      });
    }
    await run(go, manual);
    await run(markdown, manual);
    await run(additionalLanguages, { ...manual, code: false, markdownModel: "writer" });
    if (
      !replay ||
      extension.packageJSON.contributes.configuration.properties["openInline.languageModels"]
    ) {
      await run(languageModels, {
        ...manual,
        markdown: true,
        markdownModel: "writer",
        additionalLanguages: true,
        genericLanguages: ["css"],
        definitions: false,
      });
    }
    await run(toggleLanguages, {
      ...manual,
      additionalLanguages: true,
      genericLanguages: ["css", "markdown"],
      maxTokens: 73,
    });
    const commands = extension.packageJSON.contributes.commands;
    if (!replay || commands.some((c) => c.command === "openInline.completeWithAnotherModel")) {
      await run(anotherModel, { ...manual, definitions: false });
    }
    if (!replay || commands.some((c) => c.command === "openInline.completeWithInstructions")) {
      await run(projectSchema, manual);
      await run(instructions, manual);
    }
  } finally {
    server.close();
    await config().update("endpoint", endpoint, vs.ConfigurationTarget.Global);
  }
  await mark("passed");
  console.log("VSIX passed: activate, suggest, accept, undo, partial accept, move and abort.");
};
