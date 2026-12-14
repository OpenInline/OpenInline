"""Check the frozen reference, alternative and counterexample against the pinned suite."""

import csv
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

import correctness_v1
from cases import CASES
from correctness_v1 import HERE
from grade import Tests, format_file
from packages import check_package
from replay import syntax


def verify(row, spec, pin, info, cache, suite=correctness_v1):
    answer = row["answer"]
    if spec["find"] not in answer:
        raise ValueError("Alternate-control anchor changed")
    alt = answer.replace(spec["find"], spec["replace"], 1)

    def formatted(text):
        return format_file(row["left"] + text + row["right"])

    alternative = formatted(alt)
    if alternative is None or alternative == formatted(answer):
        raise ValueError("Alternate control must parse and differ after gofmt")
    with tempfile.TemporaryDirectory() as directory:
        tests = Tests(directory, suite)
        method = spec["method"]
        if method in ("branch", "function"):
            branch = suite.REGIONS[row["id"]] if method == "branch" else None
            wrong = branch.wrong if branch else CASES[row["id"]][2]
            observed = [tests.check(row, text, branch) for text in (answer, wrong, alt)]
            if observed != ["testsPassed", "testsFailed", "testsPassed"]:
                raise ValueError(f"Unexpected fixture verdicts {observed}")
            if branch is None:
                return
        variants = {"alternative": alt}
        if method == "upstream":
            variants["counterexample"] = spec["wrong"]
        env_native = sys.platform == "darwin" and os.uname().machine == "arm64"
        for native in [True, False] if method == "branch" and env_native else [False]:
            result = check_package(
                pin, row, info, variants, tests.engine, cache, native=native
            )
            if method == "branch":
                if "alternative" in result.get("compiled", []):
                    return
            else:
                grades = result.get("scores", {})
                if grades.get("alternative") == "packageTestsPassed" and (
                    (method == "contract" and "TestOpenInlineGap" in result["tests"])
                    or (
                        method == "upstream"
                        and grades.get("counterexample") == "packageTestsFailed"
                    )
                ):
                    return
        raise ValueError(f"Could not verify {method} controls")


def main(suite=correctness_v1, extra_controls=None):
    rows = suite.select(json.load(sys.stdin))
    if extra_controls:
        extra_controls(rows)
    manifest = json.loads((HERE / "correctness-v1.json").read_text())
    pins = {
        p["id"]: p
        for p in json.loads(Path(os.environ["OPENINLINE_GO_PACKAGES"]).read_text())
    }
    names = {}
    with (HERE / "package-tests.tsv").open() as source:
        for record in csv.DictReader(source, delimiter="\t"):
            names.setdefault(int(record["gap"]), []).append(record["test"])
    cache = subprocess.check_output(["go", "env", "GOCACHE"], text=True).strip()
    for row, spec, info in zip(rows, manifest, syntax(rows), strict=True):
        pin = dict(
            pins[row["id"]],
            tests=names.get(row["id"], []) if spec["method"] == "upstream" else [],
        )
        try:
            verify(row, spec, pin, info, cache, suite)
        except Exception as exc:
            raise RuntimeError(
                f"Invalid or unavailable controls at gap {row['id']}"
            ) from exc
    print(f"Verified all three controls for {len(rows)} frozen gaps.")


if __name__ == "__main__":
    main()
