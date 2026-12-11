"""Check a pinned package with a source overlay and run relevant upstream tests in WASI."""

import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import wasmtime as wasm
from contract_controls import WRONG


def _run_tests(engine, path, names):
    """Return the verdict for each selected upstream test, one isolated process per name."""
    limit = 64_000_000 if names == ["TestOpenInlineGap"] else 48_000_000
    if not path.exists() or path.stat().st_size > limit:
        return {}
    module = wasm.Module.from_file(engine, str(path))
    linker = wasm.Linker(engine)
    linker.define_wasi()
    results = {}
    for name in names:
        store = wasm.Store(engine)
        store.set_limits(memory_size=192 * 1024**2)
        store.set_fuel(120_000_000)
        temporary = tempfile.TemporaryDirectory()
        wasi = wasm.WasiConfig()
        wasi.preopen_dir(temporary.name, "/tmp")
        wasi.env = [("TMPDIR", "/tmp"), ("GODEBUG", "randautoseed=0")]
        wasi.argv = [
            "suite.test",
            "-test.v",
            "-test.count=1",
            "-test.timeout=2s",
            "-test.run=^" + name + "$",
        ]
        output = bytearray()

        def capture(data, output=output):
            output.extend(data[: max(0, 65536 - len(output))])
            return len(data)

        wasi.stdout_custom = capture
        wasi.stderr_custom = capture
        store.set_wasi(wasi)
        code = 0
        try:
            linker.instantiate(store, module).exports(store)["_start"](store)
        except wasm.ExitTrap as exc:
            code = exc.code
        except (wasm.Trap, wasm.WasmtimeError):
            continue
        finally:
            temporary.cleanup()
        if b"panic: test timed out" in output:
            continue
        if (
            not code
            and ("--- PASS: " + name + " (").encode() in output
            and output.rstrip().endswith(b"PASS")
        ):
            results[name] = "pass"
        elif code and b"panic: openinline reachability control" in output:
            results[name] = "reached"
        elif code and (
            ("--- FAIL: " + name).encode() in output
            or (
                name == "TestOpenInlineGap"
                and b"=== RUN   TestOpenInlineGap" in output
                and b"panic: runtime error:" in output
                and b"created by " in output
            )
        ):
            results[name] = "fail"
        if name in results:
            print(json.dumps([name, results[name]]), flush=True)
    return results


def run_tests(engine, path, names):
    # A guest can block in a clock or polling call without consuming WASM fuel.
    # Keep completed verdicts if the wall-clock deadline expires.
    try:
        p = subprocess.run(
            [sys.executable, __file__, str(path), *names],
            capture_output=True,
            timeout=18,
            check=False,
        )
        output = p.stdout
    except subprocess.TimeoutExpired as exc:
        output = exc.stdout or b""
    results = {}
    for line in output.splitlines():
        try:
            name, verdict = json.loads(line)
        except ValueError:
            continue
        if name in names and verdict in ("pass", "fail", "reached"):
            results[name] = verdict
    return results


def nearby_tests(directory, filename, function):
    candidates = []
    if not function or filename.endswith("_test.go"):
        return []
    for test in sorted(directory.glob("*_test.go")):
        source = test.read_text(errors="replace")
        blocks = re.split(r"(?m)^func ", source)[1:]
        for body in blocks:
            match = re.match(r"(Test[A-Za-z0-9_]+)\(", body)
            if match:
                name = match[1]
                if function.lower() in name.lower():
                    rank = 0
                elif re.search(r"\b" + re.escape(function) + r"\s*\(", body):
                    rank = 1
                elif test.name == filename[:-3] + "_test.go":
                    rank = 2
                else:
                    rank = 3
                candidates.append((rank, name))
    return [name for _, name in sorted(candidates)[:24]]


def check_package(pin, row, syntax, alternatives, engine, cache, native=False):
    file = Path(pin["root"]) / pin["file"]
    if hashlib.sha256(file.read_bytes()).hexdigest() != pin["source"]:
        raise ValueError("Unexpected package source")
    env = dict(
        os.environ,
        GOOS="wasip1",
        GOARCH="wasm",
        CGO_ENABLED="0",
        GOFLAGS="",
        GOWORK="off",
        GOENV="off",
        GOPROXY="off",
        GOSUMDB="off",
        GOTOOLCHAIN="local",
        GOCACHE=str(cache),
        GOTELEMETRY="off",
    )
    if native:
        env.update(GOOS="darwin", GOARCH="arm64")

    def go(args):
        return subprocess.run(
            ["go", *args],
            cwd=file.parent,
            env=env,
            capture_output=True,
            text=True,
            timeout=100,
            check=False,
        )

    info = go(["list", "-mod=readonly", "-json", "."])
    if info.returncode:
        return {"status": "unavailable"}
    pkg = json.loads(info.stdout)
    if not any(
        file.name in pkg.get(k, []) for k in ["GoFiles", "TestGoFiles", "XTestGoFiles"]
    ):
        return {"status": "excludedFile"}
    with tempfile.TemporaryDirectory() as directory:
        tmp = Path(directory)
        overlay = tmp / "overlay.json"
        edited = tmp / "source.go"
        replacements = {str(file): str(edited)}
        contract = (
            Path(__file__).with_name("contracts") / str(row["id"]) / "contract_test.go"
        )
        if contract.is_file() and not native:
            fixture = file.parent / "zz_openinline_contract_test.go"
            if fixture.exists():
                raise ValueError("Test overlay would replace an upstream file")
            replacements[str(fixture)] = str(contract.resolve())
        overlay.write_text(json.dumps({"Replace": replacements}))

        def build(source, name):
            edited.write_text(source)
            target = tmp / (name + ".wasm")
            if not native and row["id"] == 19:
                # This encoder file is self-contained. Its parent package uses native APIs.
                local_test = tmp / "contract_test.go"
                local_test.write_bytes(contract.read_bytes())
                p = go(
                    [
                        "test",
                        "-vet=off",
                        "-mod=readonly",
                        "-c",
                        "-o",
                        str(target),
                        str(edited),
                        str(local_test),
                    ]
                )
            elif native and not file.name.endswith("_test.go"):
                p = go(
                    [
                        "build",
                        "-p",
                        "3",
                        "-mod=readonly",
                        "-overlay",
                        str(overlay),
                        "-o",
                        str(target),
                        ".",
                    ]
                )
            else:
                p = go(
                    [
                        "test",
                        "-p",
                        "3",
                        "-vet=off",
                        "-mod=readonly",
                        "-overlay",
                        str(overlay),
                        "-c",
                        "-o",
                        str(target),
                        ".",
                    ]
                )
            # Package/dependency or tool failures don't establish a fault in an insertion.
            diagnostic = re.search(
                r"(?m)^.*" + re.escape(file.name) + r":\d+:\d+:", p.stderr
            ) or re.search(r"source\.go:\d+:\d+:", p.stderr)
            return target, (
                "ok"
                if not p.returncode
                else "buildFailed"
                if diagnostic
                else "unavailable"
            )

        reference = row["left"] + row["answer"] + row["right"]
        binary, status = build(reference, "reference")
        if status != "ok":
            return {"status": "referenceUnavailable"}
        names = pin.get("tests")
        if names is None:
            names = nearby_tests(file.parent, file.name, syntax["Function"])
        reached = []
        if (
            not native
            and names
            and binary.exists()
            and binary.stat().st_size <= 48_000_000
            and syntax["Mutant"]
        ):
            passed = [
                k for k, v in run_tests(engine, binary, names).items() if v == "pass"
            ]
            if passed:
                mutant, ok = build(syntax["Mutant"], "mutant")
                if ok == "ok":
                    reached = [
                        k
                        for k, v in run_tests(engine, mutant, passed).items()
                        if v == "reached"
                    ]
        if contract.is_file() and not native and binary.exists():
            test_name = "TestOpenInlineGap"
            if run_tests(engine, binary, [test_name]).get(test_name) == "pass":
                counterexample, ok = build(
                    row["left"] + WRONG[row["id"]] + row["right"], "counterexample"
                )
                if (
                    ok == "ok"
                    and run_tests(engine, counterexample, [test_name]).get(test_name)
                    == "fail"
                ):
                    reached.append(test_name)
        scores = {}
        compiled = []
        for key, text in alternatives.items():
            if any(d in text for d in ["//go:", "//line ", "/*line "]):
                continue
            binary, status = build(row["left"] + text + row["right"], "candidate")
            if status == "ok":
                compiled.append(key)
            if status == "buildFailed" and (native or row["id"] != 19):
                scores[key] = "buildFailed"
            elif status == "ok" and reached:
                upstream = [name for name in reached if name != "TestOpenInlineGap"]
                verdicts = run_tests(engine, binary, upstream) if upstream else {}
                if "TestOpenInlineGap" in reached:
                    verdicts.update(run_tests(engine, binary, ["TestOpenInlineGap"]))
                if "fail" in verdicts.values():
                    scores[key] = "packageTestsFailed"
                elif all(verdicts.get(k) == "pass" for k in reached):
                    scores[key] = "packageTestsPassed"
        return {
            "status": "built",
            "tests": reached,
            "scores": scores,
            "compiled": compiled,
        }


if __name__ == "__main__":
    config = wasm.Config()
    config.consume_fuel = True
    _run_tests(wasm.Engine(config), Path(sys.argv[1]), sys.argv[2:])
