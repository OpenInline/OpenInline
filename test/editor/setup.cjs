const assert = require("node:assert/strict");
const { cmd, config, mark } = require("./fixture.cjs");

module.exports = async function setup(test) {
  for (const key of ["resumePartialCompletions", "goRelatedTypes", "markdown"]) {
    await test.change(key, false);
  }
  for (const scenario of ["cancel", "apply"]) {
    await mark("setup-" + scenario);
    await cmd("openInline.guidedSetup");
    for (const key of ["resumePartialCompletions", "goRelatedTypes", "markdown"]) {
      assert.equal(config().inspect(key).globalValue, scenario === "apply", key);
    }
    assert.equal(test.mock.modelLists, 0);
    assert.equal(test.requests.length, 0);
  }
};
