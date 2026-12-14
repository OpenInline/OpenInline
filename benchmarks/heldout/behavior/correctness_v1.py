"""Frozen Go correctness cohort. All IDs refer to the original 512-gap reconstruction."""

import csv
import hashlib
import json
from collections import Counter, defaultdict
from dataclasses import asdict
from pathlib import Path

from cases import CASES, FILE_IMPORTS, SUPPORT
from contract_controls import WRONG
from regions import REGIONS

HERE = Path(__file__).resolve().parent
PASS = {
    "referenceMatch",
    "sameGoTokens",
    "testsPassed",
    "regionTestsPassed",
    "packageTestsPassed",
}
MISS = {
    "testsFailed",
    "regionTestsFailed",
    "packageTestsFailed",
    "invalidSyntax",
    "buildFailed",
    "noSuggestion",
}


def gap_digest(row):
    data = [row[k] for k in ("left", "answer", "right")]
    return hashlib.sha256(
        json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode()
    ).hexdigest()


def oracle_digests(ids, *, regions=REGIONS, support=SUPPORT):
    upstream = defaultdict(list)
    with (HERE / "package-tests.tsv").open() as source:
        for record in csv.DictReader(source, delimiter="\t"):
            upstream[int(record["gap"])].append(record["test"])
    result = {}
    for i in ids:
        contract = HERE / "contracts" / str(i) / "contract_test.go"
        checks = [
            CASES.get(i),
            support.get(i),
            sorted(FILE_IMPORTS.get(i, ())),
            asdict(regions[i]) if i in regions else None,
            WRONG.get(i),
            contract.read_text() if contract.is_file() else None,
            sorted(upstream[i]),
        ]
        result[i] = hashlib.sha256(
            json.dumps(checks, sort_keys=True).encode()
        ).hexdigest()
    return result


def select(rows):
    manifest = json.loads((HERE / "correctness-v1.json").read_text())
    by_id = {r["id"]: r for r in rows}
    if len(by_id) != len(rows) or set(by_id) != set(range(512)):
        raise ValueError("Correctness v1 requires all 512 unique source IDs")
    selected = []
    ids = [spec["id"] for spec in manifest]
    if len(ids) != 107 or ids != sorted(set(ids)):
        raise ValueError("Unexpected v1 membership")
    digests = oracle_digests(ids)
    for spec in manifest:
        if digests[spec["id"]] != spec["oracle_sha256"]:
            raise ValueError(f"Changed v1 behavioral checks at gap {spec['id']}")
        row = by_id[spec["id"]]
        if gap_digest(row) != spec["gap_sha256"]:
            raise ValueError(f"Changed source or cursor for gap {row['id']}")
        selected.append(row)
    if len({r["id"] for r in selected}) != len(manifest) or not manifest:
        raise ValueError("Invalid frozen manifest")
    return selected


def summarize(selected, verdicts, *, version="v1"):
    grades = {r["id"]: r["verdict"] for r in verdicts}
    if len(grades) != len(verdicts):
        raise ValueError("Duplicate grade ID")
    tally = Counter(grades[r["id"]] for r in selected)
    incomplete = sorted(r["id"] for r in selected if grades[r["id"]] not in PASS | MISS)
    return {
        "suite": f"go-correctness-{version}",
        "cases": len(selected),
        "passed": None if incomplete else sum(tally[k] for k in PASS),
        "unresolved": incomplete,
        "verdicts": dict(sorted(tally.items())),
    }
