const assert = require("node:assert/strict");
const { cmd, config, mark } = require("./fixture.cjs");

module.exports = async function setup(test) {
  const switches = [
    "enabled",
    "resumePartialCompletions",
    "goRelatedTypes",
    "markdown",
    "additionalLanguages",
  ];
  for (const key of switches) {
    await test.change(key, false);
  }
  for (const scenario of ["cancel", "apply", "check"]) {
    if (scenario === "check") {
      for (const key of switches) await test.change(key, false);
    }
    await mark("setup-" + scenario);
    await cmd("openInline.guidedSetup");
    for (const key of switches) {
      assert.equal(config().inspect(key).globalValue, scenario !== "cancel", key);
    }
    assert.equal(config().inspect("genericLanguages").globalValue, undefined);
    assert.equal(test.mock.modelLists, scenario === "check" ? 1 : 0);
    assert.equal(test.requests.length, 0);
  }
};
