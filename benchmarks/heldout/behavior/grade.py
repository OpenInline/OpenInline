"""Grade held-out insertions on stdin. Emit IDs and verdicts only."""

import argparse
import json
import os
import re
import subprocess
import sys
import tempfile
from contextlib import nullcontext
from pathlib import Path

import wasmtime as wasm
import correctness_v1
import correctness_v2
from cases import CASES, FILE_IMPORTS


def format_file(source):
    p = subprocess.run(
        ["gofmt"], input=source, text=True, check=False, capture_output=True, timeout=15
    )
    if p.returncode not in (0, 2):
        raise RuntimeError("gofmt failed")
    return p.stdout if p.returncode == 0 else None


class Tests:
    def __init__(self, directory, suite=correctness_v1):
        self.suite = suite
        self.directory = Path(directory)
        config = wasm.Config()
        config.consume_fuel = True
        self.engine = wasm.Engine(config)
        self.linker = wasm.Linker(self.engine)
        self.linker.define_wasi()

    def check(self, row, insertion, region=None):
        support = self.suite.SUPPORT.get(row["id"], "")
        if region:
            imports, checks = region.imports.split(), region.checks
            before, after = region.template.split("§")
            support = ""
        else:
            name, imports, _, checks = CASES[row["id"]]
            # Anchor the function boundaries in the reference buffer.
            prefix = row["left"]
            offset = prefix.rfind("\nfunc " + name + "(")
            end = row["right"].find("\n}")
            if offset < 0 or end < 0:
                raise ValueError(f"Function boundaries changed at {row['id']}")
            before, after = prefix[offset + 1 :], row["right"][: end + 2]
        function = before + insertion + after
        if "//go:" in function or "//line " in function or "/*line " in function:
            return "unverified"

        # Separate files give tests and candidate code independent Go import scopes.
        # Keep candidate imports within the scope of the pinned source file.
        def declarations(source, allowed=imports):
            return "\n".join(
                f'import "{path}"'
                for path in allowed
                if re.search(r"\b" + re.escape(path.split("/")[-1]) + r"\.", source)
            )

        assertions = "\n".join(
            f"if !({c}) {{ return {i} }}" for i, c in enumerate(checks, 1)
        )
        original = before + row["answer"] + after
        authorized = declarations(original + support)
        available = (
            imports
            if region
            else [
                path
                for path in imports
                if f'import "{path}"' in authorized
                or (
                    path in FILE_IMPORTS.get(row["id"], ())
                    and re.search(
                        r'(?m)^\s*"' + re.escape(path) + r'"\s*$', row["left"]
                    )
                )
            ]
        )
        (self.directory / "case.go").write_text(
            f"package main\n{declarations(function + support, available)}\n{support}\n{function}\n"
        )
        driver = f"""package main
{declarations(assertions)}
//go:wasmexport check
func check() (result int32) {{
    defer func() {{ if recover() != nil {{ result = -1 }} }}()
    {assertions}
    return 0
}}
func main() {{}}
"""
        (self.directory / "driver.go").write_text(driver)
        env = dict(
            os.environ,
            GOOS="wasip1",
            GOARCH="wasm",
            GO111MODULE="off",
            CGO_ENABLED="0",
            GOENV="off",
            GOFLAGS="",
            GOWORK="off",
            GOPROXY="off",
            GOTOOLCHAIN="local",
            GOTELEMETRY="off",
        )
        p = subprocess.run(
            [
                "go",
                "build",
                "-buildmode=c-shared",
                "-o",
                "test.wasm",
                "case.go",
                "driver.go",
            ],
            cwd=self.directory,
            env=env,
            check=False,
            capture_output=True,
            timeout=120,
        )
        if p.returncode:
            # An alternative may refer to a sibling declaration we didn't extract.
            return "unverified"
        module = wasm.Module.from_file(self.engine, str(self.directory / "test.wasm"))
        store = wasm.Store(self.engine)
        store.set_limits(memory_size=96 * 1024**2)
        store.set_fuel(30_000_000)
        with (
            tempfile.TemporaryDirectory() if row["id"] in (56, 378) else nullcontext()
        ) as scratch:
            wasi = wasm.WasiConfig()
            if scratch is not None:
                wasi.preopen_dir(scratch, "/tmp")
            store.set_wasi(wasi)
            exports = self.linker.instantiate(store, module).exports(store)
            exports["_initialize"](store)
            try:
                result = exports["check"](store)
            except (wasm.Trap, wasm.ExitTrap):
                # A resource limit is inconclusive. Diagnose ordinary test failures
                # with returned assertion numbers, not a generic runtime trap.
                return "unverified"
            return "testsPassed" if result == 0 else "testsFailed"


def grade(rows, tests, controls=False):
    seen = set()
    for row in rows:
        i = row["id"]
        if i in seen:
            raise ValueError("Duplicate case ID")
        seen.add(i)

        def formatted(text, row=row):
            return format_file(row["left"] + text + row["right"])

        reference = formatted(row["answer"])
        if reference is None:
            raise ValueError(f"Invalid reference at {i}")
        covered = i in CASES
        if covered:
            if tests.check(row, row["answer"]) != "testsPassed":
                raise ValueError(f"Reference failed behavioral checks at {i}")
            if controls and tests.check(row, CASES[i][2]) != "testsFailed":
                raise ValueError(f"Negative control did not fail an assertion at {i}")
        text = row["text"]
        actual = formatted(text) if text.strip() else None
        if row.get("error"):
            verdict = "requestError"
        elif not text.strip():
            verdict = "noSuggestion"
        elif actual is None:
            verdict = "invalidSyntax"
        elif actual == reference:
            verdict = "referenceMatch"
        elif covered:
            verdict = tests.check(row, text)
        else:
            verdict = "unverified"
        yield {"id": i, "verdict": verdict, "covered": covered}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--controls", action="store_true", help="also verify all negative controls"
    )
    frozen = parser.add_mutually_exclusive_group()
    frozen.add_argument("--frozen-v1", dest="version", action="store_const", const="v1")
    frozen.add_argument("--frozen-v2", dest="version", action="store_const", const="v2")
    parser.add_argument("--all-gaps", action="store_true")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as directory:
        from replay import expand

        rows = json.load(sys.stdin)
        index = os.environ.get("OPENINLINE_GO_PACKAGES")
        suite = correctness_v2 if args.version == "v2" else correctness_v1
        if args.version:
            selected = suite.select(rows)
            if not index or not {r["id"] for r in selected} <= {
                p["id"] for p in json.loads(Path(index).read_text())
            }:
                raise ValueError(
                    f"Correctness {args.version} requires the prepared Go package index"
                )
            if not args.all_gaps:
                rows = selected
        tests = Tests(directory, suite)
        verdicts = expand(rows, list(grade(rows, tests, args.controls)), tests, index)
        if args.version:
            summary = correctness_v1.summarize(selected, verdicts, version=args.version)
            key = "correctness" + args.version.upper()
            json.dump({"verdicts": verdicts, key: summary}, sys.stdout)
        else:
            json.dump(verdicts, sys.stdout)
