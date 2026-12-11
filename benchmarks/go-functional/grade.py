"""Run upstream Go unit tests with no filesystem or network access at runtime."""

import argparse
import hashlib
import json
import os
import shutil
import subprocess
import tempfile
from collections import Counter
from pathlib import Path

import wasmtime as wasm
from suite import SHA256, load

HERE = Path(__file__).resolve().parent
# The upstream reference exits a map loop early. Its result depends on iteration order.
UNSTABLE_REFERENCES = {95}


class Runner:
    def __init__(self, folder):
        self.folder = Path(folder)
        for name in ("go.mod", "go.sum"):
            shutil.copy(HERE / name, self.folder / name)
        cfg = wasm.Config()
        cfg.consume_fuel = True
        self.engine = wasm.Engine(cfg)
        self.linker = wasm.Linker(self.engine)
        self.linker.define_wasi()
        self.env = dict(
            os.environ,
            GOENV="off",
            GOFLAGS="",
            GOOS="wasip1",
            GOARCH="wasm",
            CGO_ENABLED="0",
            GOPROXY="off",
            GOWORK="off",
            GOTOOLCHAIN="local",
            GOTELEMETRY="off",
        )

    def test(self, row, insertion, negative=False):
        if any(d in insertion for d in ("//go:", "//line ", "/*line ")):
            return "unverified"
        source = row["left"] + insertion + row["right"]
        (self.folder / "task.go").write_text(source)
        (self.folder / "task_test.go").write_text(row["tests"])
        p = subprocess.run(
            ["go", "test", "-mod=readonly", "-vet=off", "-c", "-o", "test.wasm", "."],
            cwd=self.folder,
            env=self.env,
            check=False,
            capture_output=True,
            timeout=180,
        )
        if p.returncode:
            return "buildFailed"
        module = wasm.Module.from_file(self.engine, str(self.folder / "test.wasm"))
        store = wasm.Store(self.engine)
        store.set_limits(memory_size=128 * 1024**2)
        store.set_fuel(300_000_000)
        wasi = wasm.WasiConfig()
        wasi.env = [("GODEBUG", "randautoseed=0")]
        wasi.argv = ["task.test", "-test.v", "-test.count=1"]
        # Capture a bounded amount of test output in memory. No host path is mounted.
        log = bytearray()

        def output(chunk):
            log.extend(chunk[: max(0, 32768 - len(log))])
            return len(chunk)

        wasi.stdout_custom = output
        wasi.stderr_custom = output
        store.set_wasi(wasi)
        instance = self.linker.instantiate(store, module)
        code = 0
        try:
            instance.exports(store)["_start"](store)
        except wasm.ExitTrap as e:
            code = e.code
        except wasm.Trap:
            return "unverified"
        if code == 0 and b"--- PASS: Test" in log and log.rstrip().endswith(b"PASS"):
            return "testsPassed"
        if code and (b"--- FAIL: Test" in log or b"panic:" in log):
            if negative and b"panic: negative control" not in log:
                return "unverified"
            return "testsFailed"
        return "unverified"


def formatted(source):
    p = subprocess.run(
        ["gofmt"], input=source, text=True, capture_output=True, timeout=15, check=False
    )
    if p.returncode not in (0, 2):
        raise RuntimeError("Could not run gofmt")
    return p.stdout if p.returncode == 0 else None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dataset")
    parser.add_argument("--output", required=True)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--validate", action="store_true")
    mode.add_argument("--predictions")
    parser.add_argument("--controls")
    args = parser.parse_args()
    rows = load(args.dataset)
    suite_hash = hashlib.sha256(json.dumps(rows, sort_keys=True).encode()).hexdigest()
    if args.predictions:
        if not args.controls:
            parser.error("--predictions requires --controls from --validate")
        controls = json.loads(Path(args.controls).read_text())
        if (
            controls.get("suite") != suite_hash
            or controls["dataset"] != SHA256
            or len(controls["cases"]) != len(rows)
        ):
            raise ValueError("Invalid controls")
        pred = [json.loads(l) for l in Path(args.predictions).read_text().splitlines()]
        if [x["id"] for x in pred] != list(range(len(rows))):
            raise ValueError("Missing or duplicated prediction")
    out = []
    with tempfile.TemporaryDirectory() as folder:
        runner = Runner(folder)
        for r in rows:
            i = r["id"]
            if args.validate:
                pos = runner.test(r, r["answer"])
                neg = (
                    runner.test(
                        r, 'panic("negative control"); ' + r["answer"], negative=True
                    )
                    if pos == "testsPassed"
                    else None
                )
                out.append(
                    {
                        "id": i,
                        "reference": pos,
                        "negative": neg,
                        "eligible": i not in UNSTABLE_REFERENCES
                        and pos == "testsPassed"
                        and neg == "testsFailed",
                    }
                )
            else:
                control = controls["cases"][i]
                assert control["id"] == i
                p = pred[i]
                if not control["eligible"]:
                    verdict = "excluded"
                elif p.get("error"):
                    verdict = "requestError"
                elif not p["text"].strip():
                    verdict = "noSuggestion"
                else:
                    verdict = runner.test(r, p["text"])
                same = p["text"] == r["answer"]
                if verdict == "testsPassed" and not same:
                    same = formatted(r["left"] + p["text"] + r["right"]) == formatted(
                        r["left"] + r["answer"] + r["right"]
                    )
                out.append(
                    {
                        "formattedMatchAmongPasses": verdict == "testsPassed" and same,
                        "id": i,
                        "verdict": verdict,
                        "exact": p["text"] == r["answer"],
                        "ms": p["ms"],
                    }
                )
    if args.validate and not any(r["eligible"] for r in out):
        raise RuntimeError(
            "No eligible cases. Verify Go dependencies and Wasmtime setup."
        )
    Path(args.output).write_text(
        json.dumps({"dataset": SHA256, "suite": suite_hash, "cases": out}, indent=2)
        + "\n"
    )
    print(dict(Counter(x.get("verdict", x.get("eligible")) for x in out)))


if __name__ == "__main__":
    main()
