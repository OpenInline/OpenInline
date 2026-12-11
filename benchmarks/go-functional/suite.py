"""Reconstruct one deterministic insertion per HumanEval-X Go task."""

import gzip
import hashlib
import json
import re
from pathlib import Path

SHA256 = "09126ef64ac68f87296c5f3781186aedc5dec799b114d9df99d6de4a715a7830"


def load(path):
    path = Path(path)
    if hashlib.sha256(path.read_bytes()).hexdigest() != SHA256:
        raise ValueError("Unexpected HumanEval-X snapshot")
    rows = []
    with gzip.open(path, "rt") as stream:
        for i, line in enumerate(stream):
            raw = json.loads(line)
            assert raw["task_id"] == f"Go/{i}"
            # Restrict selection to executable statements in the first function.
            body = raw["canonical_solution"].splitlines(keepends=True)
            candidates = []
            for j, stmt in enumerate(body):
                if re.match(r"^}", stmt):
                    break
                if re.match(
                    r"^\s*(?:return\s+|[a-zA-Z_]\w*\s*(?::=|\+=|-=|=(?!=)))", stmt
                ) and not stmt.rstrip().endswith(("{", "(", ",")):
                    candidates.append(j)
            if not candidates:
                raise ValueError(f"No statement at {i}")
            j = candidates[
                int(hashlib.sha256(raw["task_id"].encode()).hexdigest()[:8], 16)
                % len(candidates)
            ]
            statement = body[j].strip()
            prefix = "package main\n" + raw["prompt"] + "".join(body[:j])
            indent = body[j][: len(body[j]) - len(body[j].lstrip())]
            rows.append(
                {
                    "id": i,
                    "file": "task.go",
                    "left": prefix + indent,
                    "answer": statement,
                    "right": "\n" + "".join(body[j + 1 :]),
                    "tests": raw["test_setup"]
                    + "\n"
                    + raw["test"].replace(
                        "time.Now().UnixNano()", "time.Unix(0,42).UnixNano()"
                    ),
                }
            )
    assert len(rows) == 164
    return rows


if __name__ == "__main__":
    import sys

    json.dump(
        [{k: v for k, v in row.items() if k != "tests"} for row in load(sys.argv[1])],
        sys.stdout,
    )
