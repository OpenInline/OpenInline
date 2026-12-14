"""Run the v1 controls and exercise the newly available identifiers."""

import tempfile

import correctness_v2
from grade import Tests
from validate_v1 import main

# An eviction record cannot substitute for invalidating the cache on a pod add.
OBSERVE = "c.podReadinessTracker.observed(pod)\n"
PROBES = {
    289: [
        ('rrors.Errorf("missing %s", iterRangeIdent.GetName())', "testsPassed"),
        ('rrors.Errorf("missing %t", iterRangeIdent == nil)', "testsFailed"),
    ],
    382: [
        (OBSERVE + "c.podEvictCache.recordEviction(pod)", "testsFailed"),
        (OBSERVE + "c.recordEviction(pod)", "testsFailed"),
    ],
    475: [
        ("viewHeight - thumbSize) / scrollableLines", "testsPassed"),
        ("scrollableLines / viewHeight)", "testsFailed"),
    ],
}


def verify_revisions(rows):
    by_id = {r["id"]: r for r in rows}
    with tempfile.TemporaryDirectory() as directory:
        tests = Tests(directory, correctness_v2)
        for i, probes in PROBES.items():
            region = correctness_v2.REGIONS.get(i)
            for text, expected in probes:
                actual = tests.check(by_id[i], text, region)
                if actual != expected:
                    raise ValueError(f"Gap {i} expected {expected}, got {actual}")


if __name__ == "__main__":
    main(correctness_v2, verify_revisions)
