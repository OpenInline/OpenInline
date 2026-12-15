// Keep the historical sets distinct from later stopping regressions.
function casesFor(language) {
  const cases = [...require("./" + language + ".json")];
  for (const group of ["expanded", "validation", "holdout"]) {
    for (const row of require("./" + group + ".json")) {
      if (row.lang === language) cases.push({ ...row, id: group + "-" + row.id });
    }
  }
  const stopping =
    language === "java"
      ? require("./java-stopping.json")
      : require("./stopping.json").filter((row) => row.lang === language);
  for (const row of stopping) {
    cases.push({ ...row, id: "stopping-" + row.id });
  }
  return cases;
}

module.exports = { casesFor };
