"""Read the pinned Go Fix SFT snapshot locally. Pipe the cases to run.cjs."""
import csv
import hashlib
import json
from pathlib import Path
import sys

import polars as pl

root = Path(sys.argv[1])
with Path(__file__).with_name("gaps.tsv").open(encoding="utf-8") as handle:
    gaps = list(csv.DictReader(handle, delimiter="\t"))
ids = {gap["pair_id"] for gap in gaps}
files = {}
for split, expected in [
    ("train", "a2d2fe788961146b01c6c3135314dbeb1fa22d19169d141af1b292d4bda3a25b"),
    ("test", "abd5ec4123e725ac9e7c18d7db3048e798cbc004fa5aff5f76c53ae211239255"),
]:
    path = root / "examples" / ("split=" + split) / "data_0.parquet"
    with path.open("rb") as handle:
        if hashlib.file_digest(handle, "sha256").hexdigest() != expected:
            raise ValueError(f"Unexpected snapshot for {split}")
    rows = (
        pl.scan_parquet(path, hive_partitioning=False)
        .filter(pl.col("pair_id").is_in(list(ids)))
        .select("pair_id", "repository", "path", "output_content", "fixed_content_sha256")
        .collect()
    )
    for key, repo, name, text, digest in rows.iter_rows():
        if hashlib.sha256(text.encode()).hexdigest() != digest:
            raise ValueError(f"Unexpected source hash for {key}")
        files[key] = (repo.lower(), Path(name), text)

cases = []
for i, gap in enumerate(gaps):
    repo, name, text = files[gap["pair_id"]]
    start = int(gap["offset"])
    end = start + int(gap["length"])
    if not 0 <= start < end <= len(text):
        raise ValueError(f"Invalid gap at row {i}")
    cases.append(dict(id=i, kind=gap["kind"], file=name.name, repo=repo,
                      left=text[:start], right=text[end:], answer=text[start:end]))
    if "--parent" in sys.argv[2:]:
        cases[-1]["parent"] = name.parent.name
if len(cases) != 512 or len({c["repo"] for c in cases}) != 119:
    raise ValueError("Unexpected benchmark size")
json.dump(cases, sys.stdout)
