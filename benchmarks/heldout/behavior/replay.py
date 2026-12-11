"""Apply optional package and branch checks to the held-out runner's verdicts."""

import csv
import hashlib
import json
import os
import subprocess
import sys
from pathlib import Path

import wasmtime as wasm
from packages import check_package
from regions import REGIONS

HERE = Path(__file__).resolve().parent


def syntax(rows):
    proc = subprocess.run(
        ["go", "run", str(HERE / "syntax.go")],
        input="".join(json.dumps(row) + "\n" for row in rows),
        text=True,
        capture_output=True,
        check=True,
        env=dict(os.environ, GOWORK="off", GOTOOLCHAIN="local"),
    )
    return [json.loads(line) for line in proc.stdout.splitlines()]


def expand(rows, verdicts, tests, index=None):
    roots = (
        {pin["id"]: pin for pin in json.loads(Path(index).read_text())} if index else {}
    )
    cache = subprocess.check_output(["go", "env", "GOCACHE"], text=True).strip()
    with (HERE / "package-tests.tsv").open() as source:
        frozen = {}
        for record in csv.DictReader(source, delimiter="\t"):
            frozen.setdefault(int(record["gap"]), []).append(record["test"])
    open_rows = [
        (r, v)
        for r, v in zip(rows, verdicts, strict=True)
        if v["verdict"] in ("unverified", "testsPassed", "testsFailed")
    ]
    for (row, result), info in zip(
        open_rows, syntax([r for r, _ in open_rows]), strict=True
    ):
        if info["Same"] and result["verdict"] == "unverified":
            result["verdict"] = "sameGoTokens"
        pin = roots.get(row["id"])
        if pin is None:
            continue
        pin = dict(pin, tests=frozen.get(row["id"], []))
        alt = row["text"]
        key = hashlib.sha256(alt.encode()).hexdigest()
        branch = REGIONS.get(row["id"])
        evidence = []
        for native in (
            [False, True]
            if sys.platform == "darwin" and os.uname().machine == "arm64"
            else [False]
        ):
            try:
                package = check_package(
                    pin, row, info, {key: alt}, tests.engine, cache, native=native
                )
            except (subprocess.TimeoutExpired, wasm.WasmtimeError):
                continue
            verdict = package.get("scores", {}).get(key)
            if verdict:
                evidence.append(verdict)
                if package.get("tests"):
                    result["tests"] = package["tests"]
            if verdict == "buildFailed":
                break
            if key in package.get("compiled", []) and branch is not None:
                if (
                    tests.check(row, row["answer"], branch) != "testsPassed"
                    or tests.check(row, branch.wrong, branch) != "testsFailed"
                ):
                    raise ValueError(f"Invalid branch controls at {row['id']}")
                graded = tests.check(row, alt, branch)
                if graded in ("testsPassed", "testsFailed"):
                    evidence.append("region" + graded[0].upper() + graded[1:])
                branch = None
        evidence.append(result["verdict"])
        if "buildFailed" in evidence:
            result["verdict"] = "buildFailed"
        else:
            result["verdict"] = next(
                (v for v in evidence if v.endswith("Failed")),
                next((v for v in evidence if v.endswith("Passed")), result["verdict"]),
            )
    return verdicts
