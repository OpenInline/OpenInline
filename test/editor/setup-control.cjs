// Navigate only the disposable workbench. Wait for each page before typing
// so a slow editor cannot turn an intended choice into a second toggle.
module.exports = async function setupControl({ scenario, waitForEditor, send, sessionId, press }) {
  async function choose(title, label) {
    await waitForEditor(
      `document.activeElement?.value === "" &&
       document.activeElement.closest(".quick-input-widget")?.textContent.includes(${JSON.stringify(title)})`,
      "setup page " + title,
    );
    if (!label) return;
    await send("Input.insertText", { text: label }, sessionId);
    await waitForEditor(
      `document.activeElement?.value === ${JSON.stringify(label)} &&
       document.activeElement.closest(".quick-input-widget")?.querySelector(".monaco-list-row.focused")?.textContent.includes(${JSON.stringify(label)})`,
      "setup option " + label,
    );
    await press({ key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  }

  await choose("Performance and responsiveness", "Autocomplete");
  await choose("Performance and responsiveness", "Resume Partial Completions");
  await choose("Performance and responsiveness", "Next");
  await choose("Go context", "Go Related Types");
  await choose("Go context", "Next");
  await choose("Languages and models", "Markdown");
  await choose("Languages and models", "Additional Languages");
  if (scenario === "apply") {
    const escape = { key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 };
    await choose("Languages and models", "Choose models by language");
    await choose("Guided Setup · Models", "Default model");
    await waitForEditor(
      'document.activeElement?.closest(".quick-input-widget")?.textContent.includes("Guided Setup · Default model")',
      "default model ID",
    );
    await press(escape);
    await choose("Guided Setup · Models");
    await press(escape);
  }
  await choose("Languages and models", "Next");
  await choose("Insights and appearance", "Review changes");
  if (scenario === "cancel") {
    await choose("Review changes");
    await press({ key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  } else {
    await choose(
      "Review changes",
      scenario === "check" ? "Apply and check connection" : "Apply changes",
    );
  }
};
