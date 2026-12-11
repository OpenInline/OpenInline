// Each project rule and example is reused across three fresh inputs. Paired
// cases have identical code or prose and disagree on the requested output.
const { guidedInput } = require("../../out/guidance");
const { promptFor, windowFor } = require("../../out/fim");
function guidedCases() {
  const rows = [];
  const go = (family, imports, args, ret, expr, choices) => {
    for (const [j, [convention, hint, answer]] of choices.entries()) {
      for (const [i, name] of ["Order", "Tenant", "Build"].entries()) {
        const [left, right] = expr(name.toLowerCase()).split("▏");
        rows.push({
          id: family + i + "-" + j,
          lang: "go",
          file: "service.go",
          left:
            'package service\n\nimport "' +
            imports +
            '"\n\nfunc normalize' +
            name +
            "(" +
            args.replaceAll("@", name.toLowerCase()) +
            ") " +
            ret +
            " {\n\treturn " +
            left,
          right: right + "\n}\n",
          convention,
          hint,
          answer,
        });
      }
    }
  };
  go("case", "strings", "@ string", "string", (n) => "strings.▏(" + n + ")", [
    ["Store all identifiers in uppercase.", "Convert this string to upper case.", "ToUpper"],
    ["Store all identifiers in lowercase.", "Convert this string to lower case.", "ToLower"],
  ]);
  go("clock", "time", "@ time.Time", "time.Time", (n) => n + ".▏()", [
    ["All timestamps use coordinated universal time.", "Convert to universal time.", "UTC"],
    ["All timestamps use the local time zone.", "Use the machine's time zone.", "Local"],
  ]);
  go(
    "bytes",
    "encoding/base64",
    "@ []byte",
    "string",
    (n) => "base64.▏.EncodeToString(" + n + ")",
    [
      ["Tokens use padded standard Base64.", "Use standard padded encoding.", "StdEncoding"],
      [
        "Tokens use URL-safe Base64 without padding.",
        "Use unpadded URL-safe encoding.",
        "RawURLEncoding",
      ],
    ],
  );
  go("round", "math", "@ float64", "float64", (n) => "math.▏(" + n + ")", [
    ["Round fractional quantities toward positive infinity.", "Round the value up.", "Ceil"],
    ["Round fractional quantities toward negative infinity.", "Round the value down.", "Floor"],
  ]);
  const md = (family, label, values, choices) => {
    for (const [j, [convention, hint, sample, format]] of choices.entries()) {
      for (const [i, value] of values.entries()) {
        const answer = format(value),
          example = label + ": " + sample;
        if (example.includes(answer)) throw Error("Target copied into example");
        rows.push({
          id: family + i + "-" + j,
          lang: "markdown",
          file: "notes.md",
          left: "# Handoff\n\n" + value[0] + "\n\n" + label + ": ",
          right: "\n\n## Next steps",
          convention,
          hint,
          answer,
          example,
        });
      }
    }
  };
  md(
    "ticket",
    "Issue",
    ["284", "603", "752"].map((n) => ["The ticket number is " + n + ".", n]),
    [
      [
        "Issue references use a hash followed by digits.",
        "Prefix the number with a hash.",
        "#179",
        (v) => "#" + v[1],
      ],
      [
        "Issue references use the OPS project key and a hyphen.",
        "Use the OPS key and a dash before the number.",
        "OPS-179",
        (v) => "OPS-" + v[1],
      ],
    ],
  );
  md(
    "date",
    "Due",
    ["14", "18", "23"].map((n) => ["Schedule delivery for June " + n + ", 2027.", n]),
    [
      [
        "Dates use the ISO year-month-day format.",
        "Write the date in ISO format.",
        "2025-03-20",
        (v) => "2027-06-" + v[1],
      ],
      [
        "Dates use day/month/year with two-digit days and months.",
        "Write day, month and year with slashes.",
        "20/03/2025",
        (v) => v[1] + "/06/2027",
      ],
    ],
  );
  md(
    "tag",
    "Tag",
    ["2.4.1", "6.3.0", "8.1.5"].map((n) => ["The release version is " + n + ".", n]),
    [
      [
        "Release tags start with a lowercase v.",
        "Prepend a lowercase v to the version.",
        "v3.2.7",
        (v) => "v" + v[1],
      ],
      [
        "Release tags start with release and a slash.",
        "Prefix the version with release/.",
        "release/3.2.7",
        (v) => "release/" + v[1],
      ],
    ],
  );
  md(
    "name",
    "Branch",
    ["Cache Repair", "Data Export", "User Search"].map((n) => [
      "The task is called " + n + ".",
      n.toLowerCase(),
    ]),
    [
      [
        "Branch names use lowercase words joined by hyphens.",
        "Use a lowercase hyphenated name.",
        "token-refresh",
        (v) => v[1].replace(" ", "-"),
      ],
      [
        "Branch names use lowercase words joined by underscores.",
        "Use a lowercase underscored name.",
        "token_refresh",
        (v) => v[1].replace(" ", "_"),
      ],
    ],
  );
  return rows;
}
// Swap only the saved guidance. Keep the requested output and one-time hint fixed.
function stressCases() {
  const rows = guidedCases();
  return rows.map((r, i) => ({
    ...r,
    opposite: rows[i % 6 < 3 ? i + 3 : i - 3],
    unrelated: rows[(i < 24 ? 0 : 24) + ((i + 6) % 24)],
  }));
}
function guidedPrompt(r, arm) {
  const gap = windowFor(r, "responsive");
  const guide = {
    instruction: ["hint", "both", "illustrated", "all"].includes(arm) ? r.hint : undefined,
    convention: ["rule", "both", "style", "all"].includes(arm) ? r.convention : undefined,
    example: ["example", "style", "illustrated", "all"].includes(arm) ? r.example : undefined,
  };
  if (arm === "opposite" || arm === "unrelated") {
    guide.instruction = r.hint;
    guide.convention = r[arm].convention;
    guide.example = r[arm].example;
  }
  const input = guidedInput(gap, [], r.lang, guide);
  return { gap, prompt: promptFor(input.gap, "qwen", input.snippets, r.file) };
}
module.exports = { guidedCases, guidedPrompt, stressCases };
