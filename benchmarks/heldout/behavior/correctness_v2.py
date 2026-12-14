"""Reuse the frozen v1 gaps and assertions with three more complete Go fixtures."""

from dataclasses import replace

import correctness_v1 as v1

# Keep the original dictionaries intact so both revisions can run in one process.
REGIONS = {
    **v1.REGIONS,
    289: replace(
        v1.REGIONS[289],
        template="""var errors = struct { Errorf func(string, ...any) error }{fmt.Errorf}
type identifier struct { name string }
func (id *identifier) GetName() string { return id.name }

func probe(name string) (*int, error) {
    iterRangeIdent := &identifier{name}
    fieldName := iterRangeIdent.GetName()
    _ = fieldName
    return nil, e§
}""",
    ),
    475: replace(
        v1.REGIONS[475],
        template="""func probe(viewHeight, thumbSize, scrollableLines, yOffset int) int {
    trackHeight := viewHeight
    _ = trackHeight
    thumbPos := yOffset * (§
    return thumbPos
}""",
    ),
}

SUPPORT = {
    **v1.SUPPORT,
    382: """type pod struct { id int }
type tracker struct { seen *pod }
func (t *tracker) observed(p *pod) { t.seen = p }

type podEvictionCache struct { last *pod }
func (c *podEvictionCache) recordEviction(p *pod) { c.last = p }

type podObserver struct {
    podReadinessTracker tracker
    podEvictCache podEvictionCache
    accept func(any) (*pod, bool)
    invalidatePodEvictionCache func(*pod, string)
}
func (c *podObserver) recordEviction(p *pod) { c.podEvictCache.recordEviction(p) }""",
}

# Only the changed fixtures need new digests. Check every other entry against v1.
REVISED = {
    289: "62fa62b4cbfaa947d29491bb6559e59930bdfface27cce994e27552321346641",
    382: "dc44908080818fc2f773e6b54df1e1b64a3ed073d1c36e15ce8e16ee9ef8c478",
    475: "ce3a805143b4800695c9ccc9dad082a0ac5b7ac86cb1a9efb0cb054860d1136a",
}


def select(rows):
    selected = v1.select(rows)
    ids = [row["id"] for row in selected]
    original = v1.oracle_digests(ids)
    actual = v1.oracle_digests(ids, regions=REGIONS, support=SUPPORT)
    changed = {i: actual[i] for i in ids if actual[i] != original[i]}
    if changed != REVISED:
        raise ValueError("Unexpected v2 behavioral checks")
    return selected
