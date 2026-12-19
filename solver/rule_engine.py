#!/usr/bin/env python3
"""rule_engine.py -- MaEw ("Double-Stuffed Crust #1") rule machine.

Default mode uses ONLY the public rules and clues:
  * 9x9 Latin square (rows and columns are permutations of 1..9; NO 3x3 boxes).
  * Nine hidden 4-connected 9-cell regions, each containing 1..9 once.
  * 40 outer clues (36 primary + 4 secondary) with the semantics documented
    in solver/PROTOCOL.md and solver/reports/rule-engine.md.

The API solution (.browser/puzzle.json) is NOT read in default mode.  It is
read only when --oracle is given, and its output lives in a separate
"oracle" object that never influences any status/entailment field.

CLI:
  python3 solver/rule_engine.py init [--state PATH] [--force]
  python3 solver/rule_engine.py validate-state [--state PATH] [--deep]
  python3 solver/rule_engine.py check STEP.json [--state PATH] [--deep]
                                     [--oracle] [--timeout SECONDS] [--no-z3]
                                     [--wait SECONDS]
  python3 solver/rule_engine.py apply STEP.json [--state PATH] [--audit PATH]
                                     [--timeout SECONDS] [--dry-run] [--force]
Output is a single JSON document on stdout.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
from collections import defaultdict

try:
    from z3 import (
        Solver, Int, Bool, And, Or, Not, Implies, If, Sum, Distinct,
        PbEq, sat, unsat, unknown,
    )
    Z3_AVAILABLE = True
except Exception:  # pragma: no cover
    Z3_AVAILABLE = False

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_STATE = os.path.join(ROOT, "solver", "state.json")
PUZZLE_JSON = os.path.join(ROOT, ".browser", "puzzle.json")
N = 9
CELLS = N * N

# ---------------------------------------------------------------------------
# Puzzle facts (clues are part of the puzzle statement, not the solution).
# Arrays are c1..c9 / r1..r9 in 1-based coordinates.
# ---------------------------------------------------------------------------
PRIMARY = {
    "top":    [20, 19, 3, 8, 7, 11, 12, 13, 20],
    "right":  [12, 17, 8, 5, 9, 14, 11, 19, 16],
    "bottom": [10, 9, 26, 17, 11, 17, 25, 11, 9],
    "left":   [11, 23, 11, 14, 9, 10, 1, 13, 14],
}
SECOND = {
    ("top", 5): 28,     # top c6
    ("right", 6): 16,   # right r7
    ("bottom", 0): 25,  # bottom c1
    ("left", 5): 17,    # left r6
}
SIDE_LABEL = {"top": "上", "right": "右", "bottom": "下", "left": "左"}
LINE_LABEL = lambda side, idx: ("c" if side in ("top", "bottom") else "r") + str(idx + 1)

# Oracle-only data.  NEVER used unless --oracle.
ORACLE_PARTITION_ROWS = [
    "AABBBBCCC",
    "AAAAABCCC",
    "AADDBBCEC",
    "DDDBBFEEC",
    "DFFFFFGEE",
    "DDHFFFGEE",
    "DHHIIIGEE",
    "HHHIIIGGG",
    "HHHIIIGGG",
]
ORACLE_PARTITION_SOURCE = "lead's analysis (analysis/solve_regions.py), oracle-only"


# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------
def idx_of(cell):
    """'r7c2' (1-based) -> 0-based index, or None."""
    if isinstance(cell, int):
        return cell if 0 <= cell < CELLS else None
    txt = str(cell).strip()
    m = re.fullmatch(r"[rR]([1-9])[cC]([1-9])", txt)
    if m:
        return (int(m.group(1)) - 1) * N + (int(m.group(2)) - 1)
    m = re.fullmatch(r"([a-i])([1-9])", txt)
    if m:
        col = ord(m.group(1)) - ord("a")
        row = int(m.group(2)) - 1
        return row * N + col
    return None


def cell_of(idx):
    return "r%dc%d" % (idx // N + 1, idx % N + 1)


def rc_of(idx):
    return idx // N, idx % N


def are_adjacent(a, b):
    ra, ca = rc_of(a)
    rb, cb = rc_of(b)
    return abs(ra - rb) + abs(ca - cb) == 1


def canon_pair(a, b):
    return (a, b) if a < b else (b, a)


def is_connected(indices):
    idxs = list(indices)
    if not idxs:
        return True
    s = set(idxs)
    seen = {idxs[0]}
    stack = [idxs[0]]
    while stack:
        x = stack.pop()
        r, c = rc_of(x)
        for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            rr, cc = r + dr, c + dc
            if 0 <= rr < N and 0 <= cc < N:
                q = rr * N + cc
                if q in s and q not in seen:
                    seen.add(q)
                    stack.append(q)
    return len(seen) == len(s)


def line_cells_idx(side, idx):
    """Cells from the edge inward (index 0 = cell adjacent to the clue)."""
    if side == "top":
        return [r * N + idx for r in range(N)]
    if side == "bottom":
        return [(N - 1 - r) * N + idx for r in range(N)]
    if side == "left":
        return [idx * N + c for c in range(N)]
    if side == "right":
        return [idx * N + (N - 1 - c) for c in range(N)]
    raise ValueError(side)


LINE_INWARD = {
    (side, idx): line_cells_idx(side, idx)
    for side in ("top", "right", "bottom", "left")
    for idx in range(N)
}


def sum_bounds(fixed_vals, total_cells):
    """Min/max possible sum of total_cells distinct digits 1..9 containing
    the given fixed values.  None if impossible."""
    if len(fixed_vals) > total_cells:
        return None
    if len(set(fixed_vals)) != len(fixed_vals):
        return None
    if any(v < 1 or v > 9 for v in fixed_vals):
        return None
    used = set(fixed_vals)
    r = total_cells - len(fixed_vals)
    avail = [d for d in range(1, 10) if d not in used]
    if r > len(avail):
        return None
    mn = sum(fixed_vals) + sum(avail[:r])
    mx = sum(fixed_vals) + (sum(avail[-r:]) if r else 0)
    return mn, mx


def default_state():
    return {
        "version": 1,
        "puzzle": "MaEw",
        "values": "0" * CELLS,
        "candidates": {},
        "eliminated": {},
        "same_region": [],
        "different_region": [],
        "borders": [],
        "regions": {},
        "accepted_steps": [],
    }


def z3_label(res):
    if res == sat:
        return "sat"
    if res == unsat:
        return "unsat"
    return "unknown"


class UnionFind:
    def __init__(self, n=CELLS, parent=None):
        self.p = list(parent) if parent is not None else list(range(n))
        self.rank = [0] * n if parent is None else None

    def find(self, x):
        p = self.p
        while p[x] != x:
            p[x] = p[p[x]]
            x = p[x]
        return x

    def union(self, a, b):
        ra, rb = self.find(a), self.find(b)
        if ra == rb:
            return False
        self.p[ra] = rb
        return True

    def copy(self):
        return UnionFind(parent=self.p)


# ---------------------------------------------------------------------------
# State normalization and structural validation
# ---------------------------------------------------------------------------
def _norm_digits(val, allow_zero=False):
    """Return list of ints from list/str; raises ValueError."""
    if isinstance(val, str):
        s = val.strip()
        if s == "":
            return []
        digits = [int(ch) for ch in s if ch.isdigit()]
        if len(digits) != len(s):
            raise ValueError("non-digit in digits")
    elif isinstance(val, (list, tuple)):
        digits = []
        for x in val:
            if isinstance(x, str) and x.strip().isdigit():
                digits.append(int(x))
            elif isinstance(x, int):
                digits.append(x)
            else:
                raise ValueError("invalid digit element")
    elif isinstance(val, int):
        digits = [val]
    else:
        raise ValueError("invalid digits type")
    for d in digits:
        if not (0 <= d <= 9) or (d == 0 and not allow_zero):
            raise ValueError("digit out of range")
    return digits


def normalize_state(raw):
    """Return (normalized_state, errors, warnings)."""
    errors = []
    warnings = []
    if not isinstance(raw, dict):
        return None, ["state is not a JSON object"], warnings

    version = raw.get("version", 1)
    if not isinstance(version, int) or version < 1:
        errors.append("version must be a positive integer")
        version = 1

    puzzle = raw.get("puzzle", "MaEw")
    if puzzle != "MaEw":
        warnings.append("unexpected puzzle id %r (expected 'MaEw')" % (puzzle,))

    # --- values: 81-char string or 9x9 list (or flat 81 list)
    values = raw.get("values", "0" * CELLS)
    chars = None
    if isinstance(values, str):
        chars = list(values.strip())
        if len(chars) != CELLS or any(ch not in "0123456789" for ch in chars):
            errors.append("values string must be exactly 81 chars in 0-9")
            chars = None
    elif isinstance(values, (list, tuple)):
        flat = []
        for row in values:
            if isinstance(row, (list, tuple)):
                flat.extend(row)
            else:
                flat.append(row)
        if len(flat) != CELLS:
            errors.append("values array must contain 81 entries")
        else:
            chars = []
            for x in flat:
                if isinstance(x, int) and 0 <= x <= 9:
                    chars.append(str(x))
                elif isinstance(x, str) and len(x) == 1 and x in "0123456789":
                    chars.append(x)
                else:
                    errors.append("invalid value entry %r" % (x,))
                    break
    else:
        errors.append("values must be a string or array")
    if chars is None:
        chars = list("0" * CELLS)
    values_str = "".join(chars)

    def parse_map(field, allowed_zero=False):
        out = {}
        obj = raw.get(field, {})
        if obj is None:
            obj = {}
        if not isinstance(obj, dict):
            errors.append("%s must be an object" % field)
            return out
        for key, val in obj.items():
            idx = idx_of(key)
            if idx is None:
                errors.append("%s: bad cell %r" % (field, key))
                continue
            try:
                digits = _norm_digits(val, allow_zero=allowed_zero)
            except ValueError as e:
                errors.append("%s[%s]: %s" % (field, key, e))
                continue
            if len(set(digits)) != len(digits):
                warnings.append("%s[%s]: duplicate digits removed" % (field, key))
                digits = sorted(set(digits))
            if not digits:
                continue
            out[cell_of(idx)] = sorted(digits)
        return out

    candidates = parse_map("candidates")
    eliminated = parse_map("eliminated")

    def parse_pairs(field):
        out = set()
        raw_list = raw.get(field, [])
        if raw_list is None:
            raw_list = []
        if not isinstance(raw_list, list):
            errors.append("%s must be a list" % field)
            return out
        for item in raw_list:
            if not isinstance(item, (list, tuple)) or len(item) != 2:
                errors.append("%s: entries must be pairs of cells" % field)
                continue
            a, b = idx_of(item[0]), idx_of(item[1])
            if a is None or b is None:
                errors.append("%s: bad cell in %r" % (field, item))
                continue
            if a == b:
                errors.append("%s: pair with identical cells %r" % (field, item))
                continue
            out.add(canon_pair(a, b))
        return out

    same_region = parse_pairs("same_region")
    different_region = parse_pairs("different_region")
    borders = parse_pairs("borders")

    # --- regions
    regions_raw = raw.get("regions", {})
    regions = {}
    if regions_raw is None:
        regions_raw = {}
    if not isinstance(regions_raw, dict):
        errors.append("regions must be an object")
        regions_raw = {}
    for label, cells in regions_raw.items():
        if not isinstance(label, str) or not label or "=" in label or "|" in label:
            errors.append("regions: bad label %r" % (label,))
            continue
        if not isinstance(cells, (list, tuple)):
            errors.append("regions[%s]: must be a list of cells" % label)
            continue
        idxs = []
        ok = True
        for cell in cells:
            i = idx_of(cell)
            if i is None:
                errors.append("regions[%s]: bad cell %r" % (label, cell))
                ok = False
                break
            idxs.append(i)
        if not ok:
            continue
        if len(set(idxs)) != len(idxs):
            errors.append("regions[%s]: duplicate cells" % label)
            idxs = sorted(set(idxs))
        if len(idxs) != 9:
            errors.append("regions[%s]: declared complete region must have 9 cells, got %d" % (label, len(idxs)))
        if not is_connected(idxs):
            errors.append("regions[%s]: region is not 4-connected" % label)
        regions[label] = sorted(idxs)

    accepted_steps = raw.get("accepted_steps", [])
    if accepted_steps is None:
        accepted_steps = []
    if not isinstance(accepted_steps, list):
        errors.append("accepted_steps must be a list")
        accepted_steps = []
    acc = []
    for x in accepted_steps:
        if isinstance(x, int):
            acc.append(x)
        elif isinstance(x, dict) and isinstance(x.get("step"), int):
            acc.append(x["step"])
        else:
            warnings.append("accepted_steps: non-integer entry ignored: %r" % (x,))
    if len(set(acc)) != len(acc):
        warnings.append("accepted_steps has duplicates")

    norm = {
        "version": version,
        "puzzle": puzzle,
        "values": values_str,
        "candidates": candidates,
        "eliminated": eliminated,
        "same_region": sorted(same_region),
        "different_region": sorted(different_region),
        "borders": sorted(borders),
        "regions": regions,
        "accepted_steps": acc,
    }
    return norm, errors, warnings


# ---------------------------------------------------------------------------
# State analysis: DSU, forced values from clues, local candidates, local checks
# ---------------------------------------------------------------------------
class Analysis:
    def __init__(self):
        self.errors = []
        self.warnings = []
        self.notes = []
        self.forced_values = {}        # idx -> digit (derived locally from clues)
        self.forced_value_reasons = {} # idx -> str
        self.forced_borders = set()    # set of canonical adjacent pairs (idx, idx)
        self.k1_known = {}             # (side, idx) -> first-run length
        self.values = [0] * CELLS      # state values as ints
        self.fixed = [0] * CELLS       # state values + locally forced values
        self.eliminated = [set() for _ in range(CELLS)]
        self.candidates = {}           # idx -> set(digits)
        self.local_candidates = [set() for _ in range(CELLS)]
        self.comp_of = [0] * CELLS
        self.comp_members = []
        self.comp_size = []
        self.comp_digits = []
        self.comp_region_label = {}
        self.known_region_of_cell = {}
        self.diff_comp_edges = set()
        self.dsu = UnionFind()
        self.filled = 0
        self.ok = True

    def add_error(self, msg):
        self.errors.append(msg)

    def add_warning(self, msg):
        self.warnings.append(msg)

    def add_forced(self, idx, val, reason):
        if not (1 <= val <= 9):
            self.add_error("forced value out of range at %s: %r (%s)" % (cell_of(idx), val, reason))
            return False
        if self.values[idx] > 0:
            if self.values[idx] != val:
                self.add_error("clue forces %s=%d but state has %d (%s)" % (cell_of(idx), val, self.values[idx], reason))
                return False
            return True
        if idx in self.forced_values:
            if self.forced_values[idx] != val:
                self.add_error("clue forces %s=%d and %d (%s)" % (cell_of(idx), self.forced_values[idx], val, reason))
                return False
            return True
        self.forced_values[idx] = val
        self.forced_value_reasons[idx] = reason
        return True

    def add_forced_border(self, a, b, reason):
        key = canon_pair(a, b)
        if self.comp_of[a] == self.comp_of[b]:
            self.add_error("clue forces border %s|%s but state puts them in one region (%s)" % (cell_of(a), cell_of(b), reason))
            return False
        self.forced_borders.add(key)
        return True

    def forced_different(self, a, b):
        """Sound local test: do the state/region rules force a and b into
        different regions?"""
        ca, cb = self.comp_of[a], self.comp_of[b]
        if ca == cb:
            return False
        # a known complete region excludes every cell outside it
        if self.comp_region_label.get(ca) is not None or self.comp_region_label.get(cb) is not None:
            return True
        # two forced-same components that already contain the same digit
        if self.comp_digits[ca] & self.comp_digits[cb]:
            return True
        if frozenset((ca, cb)) in self.diff_comp_edges:
            return True
        if self.comp_size[ca] + self.comp_size[cb] > 9:
            return True
        if self.comp_size[ca] + self.comp_size[cb] == 9:
            if not is_connected(self.comp_members[ca] + self.comp_members[cb]):
                return True
        return False

    def rebuild_comps(self):
        dsu = self.dsu
        groups = defaultdict(list)
        for i in range(CELLS):
            groups[dsu.find(i)].append(i)
        roots = sorted(groups.keys(), key=lambda r: min(groups[r]))
        self.comp_of = [0] * CELLS
        self.comp_members = []
        for cid, root in enumerate(roots):
            members = sorted(groups[root])
            self.comp_members.append(members)
            for i in members:
                self.comp_of[i] = cid
        self.comp_size = [len(m) for m in self.comp_members]
        self.comp_digits = [set() for _ in self.comp_members]
        self.comp_region_label = {}
        for i in range(CELLS):
            if self.fixed[i]:
                self.comp_digits[self.comp_of[i]].add(self.fixed[i])
        for i, label in self.known_region_of_cell.items():
            self.comp_region_label[self.comp_of[i]] = label

    def recompute_local_candidates(self):
        for i in range(CELLS):
            if self.fixed[i]:
                self.local_candidates[i] = {self.fixed[i]}
                continue
            cand = set(range(1, 10))
            cand -= self.eliminated[i]
            r, c = rc_of(i)
            for cc in range(N):
                j = r * N + cc
                if j != i and self.fixed[j]:
                    cand.discard(self.fixed[j])
            for rr in range(N):
                j = rr * N + c
                if j != i and self.fixed[j]:
                    cand.discard(self.fixed[j])
            # same forced-region component: no two cells share a digit
            comp = self.comp_of[i]
            for j in self.comp_members[comp]:
                if j != i and self.fixed[j]:
                    cand.discard(self.fixed[j])
            self.local_candidates[i] = cand


def _clue_analysis(an):
    """Local, sound deductions from the 40 clues.  Fills an.forced_values,
    an.forced_borders, an.k1_known, and appends consistency errors."""
    vals = an.values

    for side in ("top", "right", "bottom", "left"):
        for line_idx in range(N):
            cells = LINE_INWARD[(side, line_idx)]
            clue1 = PRIMARY[side][line_idx]
            v = [vals[c] for c in cells]
            label = "%s %s" % (SIDE_LABEL[side], LINE_LABEL(side, line_idx))

            def edge_same(i):
                return an.comp_of[cells[i]] == an.comp_of[cells[i + 1]]

            def edge_diff(i):
                return an.forced_different(cells[i], cells[i + 1])

            # forced-same prefix length s (cells 0..s-1 are provably same region)
            s = 1
            while s < 9 and edge_same(s - 1):
                s += 1

            if s == 9:
                if clue1 != 45:
                    an.add_error("%s: all 9 cells are forced same region, so the first run sum is 45, but primary clue is %d" % (label, clue1))
                an.k1_known[(side, line_idx)] = 9
                continue

            k1_known = None

            # clue 1 or 2: with distinct digits a first run of >=2 cells sums to >=3
            if clue1 <= 2:
                an.add_forced(cells[0], clue1, "%s primary clue %d forces first run = single cell" % (label, clue1))
                if edge_same(0):
                    an.add_error("%s: primary clue %d forces a border after the first cell, but state puts r?c? and next cell same region" % (label, clue1))
                else:
                    an.add_forced_border(cells[0], cells[1], "%s primary clue %d forces first run of length 1" % (label, clue1))
                    k1_known = 1

            if v[0] > clue1:
                an.add_error("%s: first cell %s=%d already exceeds primary clue %d" % (label, cell_of(cells[0]), v[0], clue1))

            fixed_s = [v[i] for i in range(s) if v[i] > 0]
            unknown_s = [i for i in range(s) if v[i] == 0]
            known_sum = sum(fixed_s)
            all_fixed = len(unknown_s) == 0
            bounds = sum_bounds(fixed_s, s)
            if bounds is None:
                an.add_error("%s: fixed values in forced-same prefix are inconsistent (duplicate/out of range)" % label)
            else:
                mn, mx = bounds
                if clue1 < mn:
                    an.add_error("%s: primary clue %d is below the minimum possible sum %d of the %d forced-same cells" % (label, clue1, mn, s))
                if all_fixed and known_sum > clue1:
                    an.add_error("%s: first %d forced-same cells sum to %d > primary clue %d" % (label, s, known_sum, clue1))
                if all_fixed and known_sum == clue1:
                    an.add_forced_border(cells[s - 1], cells[s],
                                         "%s: first %d forced-same cells sum to primary clue %d; next cell would exceed" % (label, s, clue1))
                    k1_known = s
                if (not all_fixed) and bounds[0] == clue1:
                    # first s cells already attain the minimum possible sum; adding any cell would exceed
                    an.add_forced_border(cells[s - 1], cells[s],
                                         "%s: %d forced-same cells have minimum possible sum %d = clue" % (label, s, clue1))
                    k1_known = s
                    if len(unknown_s) == 1:
                        vv = clue1 - known_sum
                        an.add_forced(cells[unknown_s[0]], vv,
                                      "%s: forced-same prefix min sum equals clue %d" % (label, clue1))

            # if the border after the forced-same prefix is already known, first run has length s
            if edge_diff(s - 1):
                k1_known = s

            # if a known border fixes first run length, validate / complete its sum
            if k1_known is not None:
                k = k1_known
                seg = cells[:k]
                sv = [vals[c] for c in seg]
                fixed_seg = [x for x in sv if x > 0]
                unk_seg = [i for i in range(k) if sv[i] == 0]
                if k == 9:
                    if clue1 != 45:
                        an.add_error("%s: first run covers the whole row/column, sum must be 45, clue is %d" % (label, clue1))
                elif len(unk_seg) == 0:
                    if sum(fixed_seg) != clue1:
                        an.add_error("%s: fixed first %d cells sum to %d, primary clue is %d" % (label, k, sum(fixed_seg), clue1))
                elif len(unk_seg) == 1:
                    vv = clue1 - sum(fixed_seg)
                    an.add_forced(seg[unk_seg[0]], vv, "%s: first run length %d and clue %d" % (label, k, clue1))
                else:
                    b = sum_bounds(fixed_seg, k)
                    if b is not None and not (b[0] <= clue1 <= b[1]):
                        an.add_error("%s: primary clue %d not achievable as sum of first %d cells" % (label, clue1, k))
                an.k1_known[(side, line_idx)] = k

            # ---- second clue: cumulative through the second run ----
            if (side, line_idx) in SECOND:
                clue2 = SECOND[(side, line_idx)]
                if clue2 <= clue1:
                    an.add_error("%s: second clue %d must exceed primary clue %d" % (label, clue2, clue1))
                if k1_known is None:
                    continue
                k1 = k1_known
                if k1 >= 9:
                    an.add_error("%s: has a second clue but first run covers the whole line" % label)
                    continue
                start = k1
                target = clue2 - clue1
                s2 = 1
                while start + s2 < 9 and edge_same(start + s2 - 1):
                    s2 += 1
                if start + s2 == 9:
                    # second region runs to the far edge: no second border, cumulative sum 45
                    if clue2 != 45:
                        an.add_error("%s: second run reaches the far edge (no second border; cumulative would be 45), but second clue is %d" % (label, clue2))
                    continue
                edge_after = start + s2 - 1
                sv2 = [vals[cells[i]] for i in range(start, start + s2)]
                fixed2 = [x for x in sv2 if x > 0]
                unk2 = [i for i in range(start, start + s2) if vals[cells[i]] == 0]
                known2 = sum(fixed2)
                b2 = sum_bounds(fixed2, s2)
                if b2 is not None and target < b2[0]:
                    an.add_error("%s: second-segment clue sum %d is below minimum possible sum %d of %d forced-same cells" % (label, target, b2[0], s2))
                k2_known = None
                if edge_diff(edge_after):
                    k2_known = start + s2
                elif len(unk2) == 0 and known2 == target:
                    an.add_forced_border(cells[start + s2 - 1], cells[start + s2],
                                         "%s: second run of %d cells sums to %d = clue2-clue1" % (label, s2, target))
                    k2_known = start + s2
                elif len(unk2) > 0 and b2 is not None and b2[0] == target:
                    an.add_forced_border(cells[start + s2 - 1], cells[start + s2],
                                         "%s: second run min possible sum equals clue2-clue1=%d" % (label, target))
                    k2_known = start + s2
                if k2_known is not None and k2_known < 9:
                    seg2 = [vals[cells[i]] for i in range(start, k2_known)]
                    f2 = [x for x in seg2 if x > 0]
                    u2 = [i for i in range(start, k2_known) if vals[cells[i]] == 0]
                    if len(u2) == 0:
                        if sum(f2) != target:
                            an.add_error("%s: second run (cells %d..%d) sums to %d, expected clue2-clue1=%d" % (label, start + 1, k2_known, sum(f2), target))
                    elif len(u2) == 1:
                        vv = target - sum(f2)
                        an.add_forced(cells[u2[0]], vv, "%s: second run length %d and clue2-clue1=%d" % (label, k2_known - start, target))
                    else:
                        b = sum_bounds(f2, k2_known - start)
                        if b is not None and not (b[0] <= target <= b[1]):
                            an.add_error("%s: second run sum %d not achievable with %d cells" % (label, target, k2_known - start))

    return an


def analyze_state(norm, deep=False, timeout_s=60.0):
    """Build an Analysis for a normalized state; local checks + optional deep."""
    an = Analysis()
    an.errors.extend([])
    an.values = [int(ch) for ch in norm["values"]]
    an.filled = sum(1 for v in an.values if v > 0)
    an.candidates = {idx_of(k): set(v) for k, v in norm["candidates"].items()}
    an.eliminated = [set() for _ in range(CELLS)]
    for k, v in norm["eliminated"].items():
        an.eliminated[idx_of(k)] = set(v)

    # ---- basic values: Latin rows/columns ----
    for r in range(N):
        seen = {}
        for c in range(N):
            v = an.values[r * N + c]
            if v:
                if v in seen:
                    an.add_error("row %d has duplicate fixed digit %d at %s and %s" % (r + 1, v, cell_of(seen[v]), cell_of(r * N + c)))
                seen[v] = r * N + c
    for c in range(N):
        seen = {}
        for r in range(N):
            v = an.values[r * N + c]
            if v:
                if v in seen:
                    an.add_error("column %d has duplicate fixed digit %d at %s and %s" % (c + 1, v, cell_of(seen[v]), cell_of(r * N + c)))
                seen[v] = r * N + c

    # ---- build DSU from same_region + declared complete regions ----
    dsu = UnionFind()
    for a, b in norm["same_region"]:
        dsu.union(a, b)
    for label, cells in norm["regions"].items():
        if cells:
            for x in cells[1:]:
                dsu.union(cells[0], x)
    an.dsu = dsu
    an.known_region_of_cell = {i: label for label, cells in norm["regions"].items() for i in cells}

    # temporary components with state values only
    an.fixed = list(an.values)
    an.rebuild_comps()
    comp_label = {}
    for label, cells in norm["regions"].items():
        if not cells:
            continue
        root = dsu.find(cells[0])
        if root in comp_label and comp_label[root] != label:
            an.add_error("regions %r and %r are merged by same_region but are different complete regions" % (comp_label[root], label))
        comp_label[root] = label
    # component-level constraints: size, known region labels, duplicate digits
    diff_comp = set()
    for i in range(CELLS):
        cid = an.comp_of[i]
        if len(an.comp_members[cid]) > 9:
            an.add_error("same_region closure at %s has %d cells (>9)" % (cell_of(i), len(an.comp_members[cid])))
        # duplicate fixed digits inside a forced-same component
        seen = {}
        for j in an.comp_members[cid]:
            v = an.values[j]
            if v:
                if v in seen:
                    an.add_error("forced-same component contains digit %d twice (%s and %s)" % (v, cell_of(seen[v]), cell_of(j)))
                seen[v] = j
        if comp_label.get(dsu.find(i)) is not None:
            an.comp_region_label[cid] = comp_label[dsu.find(i)]
            if len(an.comp_members[cid]) != 9:
                an.add_error("declared complete region %r now has %d cells after same_region closure" % (comp_label[dsu.find(i)], len(an.comp_members[cid])))
    for a, b in norm["different_region"]:
        ca, cb = an.comp_of[a], an.comp_of[b]
        if ca == cb:
            an.add_error("different_region (%s,%s) conflicts with same_region closure" % (cell_of(a), cell_of(b)))
        else:
            diff_comp.add(frozenset((ca, cb)))
    for a, b in norm["borders"]:
        if not are_adjacent(a, b):
            an.add_error("borders entry (%s,%s) is not adjacent" % (cell_of(a), cell_of(b)))
        ca, cb = an.comp_of[a], an.comp_of[b]
        if ca == cb:
            an.add_error("border %s|%s conflicts with same_region closure" % (cell_of(a), cell_of(b)))
        else:
            diff_comp.add(frozenset((ca, cb)))
    an.diff_comp_edges = diff_comp

    # border <-> adjacent different_region bookkeeping warnings
    diff_pairs = set(norm["different_region"])
    border_pairs = set(norm["borders"])
    for p in border_pairs:
        if p not in diff_pairs:
            an.add_warning("border %s|%s is not listed in different_region (normalized logically)" % (cell_of(p[0]), cell_of(p[1])))
    for p in diff_pairs:
        if are_adjacent(p[0], p[1]) and p not in border_pairs:
            an.add_warning("adjacent different_region %s|%s is not listed in borders" % (cell_of(p[0]), cell_of(p[1])))

    # ---- local clue deductions ----
    _clue_analysis(an)

    # combine state values + forced values
    fixed = list(an.values)
    for i, val in an.forced_values.items():
        if fixed[i] and fixed[i] != val:
            an.add_error("forced value %s=%d conflicts with state value %d" % (cell_of(i), val, fixed[i]))
        fixed[i] = val
    an.fixed = fixed
    an.rebuild_comps()

    # re-check component-level conditions after forced values
    for i in range(CELLS):
        cid = an.comp_of[i]
        if an.comp_region_label.get(cid) is not None and len(an.comp_members[cid]) != 9:
            # already reported; avoid duplicate
            pass
    for r in range(N):
        seen = {}
        for c in range(N):
            j = r * N + c
            v = an.fixed[j]
            if v:
                if v in seen:
                    an.add_error("after local clue deductions, row %d has digit %d at %s and %s" % (r + 1, v, cell_of(seen[v]), cell_of(j)))
                seen[v] = j
    for c in range(N):
        seen = {}
        for r in range(N):
            j = r * N + c
            v = an.fixed[j]
            if v:
                if v in seen:
                    an.add_error("after local clue deductions, column %d has digit %d at %s and %s" % (c + 1, v, cell_of(seen[v]), cell_of(j)))
                seen[v] = j
    # duplicate digits inside components after forced values
    for cid, members in enumerate(an.comp_members):
        seen = {}
        for j in members:
            v = an.fixed[j]
            if v:
                if v in seen:
                    an.add_error("forced-same component contains digit %d twice after deductions (%s and %s)" % (v, cell_of(seen[v]), cell_of(j)))
                seen[v] = j

    # validate forced borders against the (possibly enriched) comps
    for a, b in an.forced_borders:
        if an.comp_of[a] == an.comp_of[b]:
            an.add_error("clue-forced border %s|%s conflicts with state same_region" % (cell_of(a), cell_of(b)))

    # eliminated digits vs fixed values
    for i in range(CELLS):
        for d in an.eliminated[i]:
            if an.fixed[i] == d:
                an.add_error("cell %s is fixed/forced to %d but also listed as eliminated" % (cell_of(i), d))

    # local candidates
    an.recompute_local_candidates()

    # candidates / eliminated versus local candidates
    for i in range(CELLS):
        if not an.local_candidates[i]:
            an.add_error("cell %s has no locally possible digit" % cell_of(i))
    for i, cand in an.candidates.items():
        allowed = an.local_candidates[i] if not an.fixed[i] else {an.fixed[i]}
        bad = sorted(cand - allowed)
        if bad:
            an.add_error("candidates at %s include locally impossible digit(s) %s" % (cell_of(i), bad))
        if an.fixed[i] and cand != {an.fixed[i]}:
            # subset check above already allows only fixed value; keep explicit
            pass
    for i, d in ((i, d) for i in range(CELLS) for d in sorted(an.eliminated[i])):
        if d not in an.local_candidates[i] and an.fixed[i] != d:
            # expected for eliminated digits; nothing to do
            pass

    # candidate state must not include eliminated digits (already excluded from local candidates
    # for unfixed cells; fixed cells handled above)

    # derived local facts (informational)
    if an.forced_values:
        an.notes.append("local clue analysis derives forced values: " + ", ".join(
            "%s=%d" % (cell_of(i), v) for i, v in sorted(an.forced_values.items())))
    if an.forced_borders:
        an.notes.append("local clue analysis derives forced borders: " + ", ".join(
            "%s|%s" % (cell_of(a), cell_of(b)) for a, b in sorted(an.forced_borders)))

    result = {
        "ok": len(an.errors) == 0,
        "errors": an.errors,
        "warnings": an.warnings,
        "notes": an.notes,
        "stats": {
            "version": norm["version"],
            "accepted_steps": len(norm["accepted_steps"]),
            "filled": an.filled,
            "forced_values_from_clues": len(an.forced_values),
            "local_candidates_empty": sum(1 for s in an.local_candidates if not s),
            "candidates_cells": len(norm["candidates"]),
            "eliminated_cells": len(norm["eliminated"]),
            "same_region_pairs": len(norm["same_region"]),
            "different_region_pairs": len(norm["different_region"]),
            "borders": len(norm["borders"]),
            "known_regions": len(norm["regions"]),
        },
        "derived": {
            "forced_values": {cell_of(i): v for i, v in sorted(an.forced_values.items())},
            "forced_borders": [[cell_of(a), cell_of(b)] for a, b in sorted(an.forced_borders)],
            "k1_known": {"%s[%d]" % (s, i + 1): k for (s, i), k in sorted(an.k1_known.items())},
        },
    }

    if deep:
        deep_info = deep_state_check(norm, timeout_s)
        result["deep"] = deep_info
        if deep_info.get("status") == "unsat":
            an.add_error("state is UNSAT under the full rule model: " + "; ".join(deep_info.get("errors", [])))
            result["ok"] = False
            result["errors"] = an.errors
        elif deep_info.get("status") == "unknown":
            result["warnings"].append("deep state check timed out/unknown; local checks still passed")
    return an, result


# ---------------------------------------------------------------------------
# Full Z3 model of the whole puzzle (rules + current state)
# ---------------------------------------------------------------------------
class FullModel:
    def __init__(self, norm, timeout_s=60.0, z3_timeout_ms=None):
        if not Z3_AVAILABLE:
            raise RuntimeError("z3 is not available")
        self.norm = norm
        self.timeout_ms = int((z3_timeout_ms if z3_timeout_ms is not None else timeout_s * 1000))
        self.s = Solver()
        self.s.set("timeout", self.timeout_ms)
        self._build()

    def _build(self):
        s = self.s
        norm = self.norm
        X = [[Int("x_%d_%d" % (r, c)) for c in range(N)] for r in range(N)]
        R = [[Int("R_%d_%d" % (r, c)) for c in range(N)] for r in range(N)]
        rank = [[Int("rank_%d_%d" % (r, c)) for c in range(N)] for r in range(N)]
        self.X, self.R, self.rank = X, R, rank

        for r in range(N):
            for c in range(N):
                s.add(X[r][c] >= 1, X[r][c] <= 9)
                s.add(R[r][c] >= 0, R[r][c] <= 8)
                s.add(rank[r][c] >= 0, rank[r][c] <= 8)
        for r in range(N):
            s.add(Distinct(X[r]))
        for c in range(N):
            s.add(Distinct([X[r][c] for r in range(N)]))

        # ---- known complete regions ----
        labels = sorted(norm["regions"].keys())
        m = len(labels)
        self.known_labels = labels
        known_cells = {}
        for k, label in enumerate(labels):
            cells = set(norm["regions"][label])
            known_cells[k] = cells
            for i in range(CELLS):
                r, c = rc_of(i)
                if i in cells:
                    s.add(R[r][c] == k)
                else:
                    s.add(R[r][c] != k)

        # ---- region size, digit content, root, connectivity ----
        for k in range(9):
            s.add(PbEq([(R[r][c] == k, 1) for r in range(N) for c in range(N)], 9))
            s.add(PbEq([(And(R[r][c] == k, rank[r][c] == 0), 1)
                        for r in range(N) for c in range(N)], 1))
            for d in range(1, 10):
                s.add(PbEq([(And(R[r][c] == k, X[r][c] == d), 1)
                            for r in range(N) for c in range(N)], 1))
        for r in range(N):
            for c in range(N):
                nbrs = []
                for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    rr, cc = r + dr, c + dc
                    if 0 <= rr < N and 0 <= cc < N:
                        nbrs.append(And(R[rr][cc] == R[r][c], rank[rr][cc] == rank[r][c] - 1))
                s.add(Implies(rank[r][c] > 0, Or(nbrs)))

        # ---- canonical labels for unknown regions ----
        unknown_cells = [i for i in range(CELLS) if not any(i in known_cells[k] for k in range(m))]
        # Only labels m..8 may be used on unknown cells; known labels are excluded above.
        for pos, i in enumerate(unknown_cells):
            r, c = rc_of(i)
            if pos == 0:
                # the first unknown cell starts the first unknown label
                s.add(R[r][c] == m)
            else:
                for k in range(m + 1, 9):
                    earlier = [unknown_cells[j] for j in range(pos)]
                    s.add(Implies(R[r][c] == k,
                                  Or([R[qc // N][qc % N] == k - 1 for qc in earlier])))
        if m == 9:
            pass

        # ---- state values / eliminated / same / different / borders ----
        for i in range(CELLS):
            r, c = rc_of(i)
            v = norm["values"][i]
            if v != "0":
                s.add(X[r][c] == int(v))
            for d in norm["eliminated"].get(cell_of(i), []):
                s.add(X[r][c] != d)
        for a, b in norm["same_region"]:
            ra, ca = rc_of(a)
            rb, cb = rc_of(b)
            s.add(R[ra][ca] == R[rb][cb])
        for a, b in norm["different_region"]:
            ra, ca = rc_of(a)
            rb, cb = rc_of(b)
            s.add(R[ra][ca] != R[rb][cb])
        for a, b in norm["borders"]:
            ra, ca = rc_of(a)
            rb, cb = rc_of(b)
            s.add(R[ra][ca] != R[rb][cb])

        # ---- 40 clue constraints ----
        self._add_clues(X, R)

    def _add_clues(self, X, R):
        s = self.s
        B = {}
        for side in ("top", "right", "bottom", "left"):
            for line_idx in range(N):
                cells = LINE_INWARD[(side, line_idx)]
                clue = PRIMARY[side][line_idx]
                bs = [Bool("b_%s_%d_%d" % (side, line_idx, k)) for k in range(1, 9)]
                B[(side, line_idx)] = bs
                for k in range(1, 9):
                    # b_k -> first k cells in one region, cell k+1 in another
                    same = []
                    r0, c0 = rc_of(cells[0])
                    for i in range(1, k):
                        ri, ci = rc_of(cells[i])
                        same.append(R[ri][ci] == R[r0][c0])
                    rk, ck = rc_of(cells[k - 1])
                    rn, cn = rc_of(cells[k])
                    s.add(Implies(bs[k - 1], And(same + [R[rk][ck] != R[rn][cn]])))
                s.add(Or([And(bs[k - 1],
                              Sum([X[rc_of(cells[i])[0]][rc_of(cells[i])[1]] for i in range(k)]) == clue)
                          for k in range(1, 9)]))
        for (side, line_idx), clue2 in SECOND.items():
            cells = LINE_INWARD[(side, line_idx)]
            bs = B[(side, line_idx)]
            ds = [Bool("d_%s_%d_%d" % (side, line_idx, k)) for k in range(2, 9)]
            for kk, k in enumerate(range(2, 9)):
                opts = []
                for j in range(1, k):
                    same = []
                    rj, cj = rc_of(cells[j])
                    for i in range(j + 1, k):
                        ri, ci = rc_of(cells[i])
                        same.append(R[ri][ci] == R[rj][cj])
                    rk, ck = rc_of(cells[k - 1])
                    rn, cn = rc_of(cells[k])
                    opts.append(And([bs[j - 1]] + same + [R[rk][ck] != R[rn][cn]]))
                s.add(Implies(ds[kk], Or(opts)))
            s.add(Or([And(ds[kk],
                          Sum([X[rc_of(cells[i])[0]][rc_of(cells[i])[1]] for i in range(k)]) == clue2)
                      for kk, k in enumerate(range(2, 9))]))

    # -- model extraction --
    def model_data(self, m):
        Xv = [[m.evaluate(self.X[r][c]).as_long() for c in range(N)] for r in range(N)]
        Rv = [[m.evaluate(self.R[r][c]).as_long() for c in range(N)] for r in range(N)]
        return {"X": Xv, "R": Rv}

    @staticmethod
    def data_to_json(data):
        return {
            "values": "".join(str(data["X"][r][c]) for r in range(N) for c in range(N)),
            "regions": ["".join("ABCDEFGHI"[data["R"][r][c]] for c in range(N)) for r in range(N)],
        }

    def check(self, extra=None):
        self.s.push()
        if extra is not None:
            self.s.add(extra(self.X, self.R))
        res = self.s.check()
        data = self.model_data(self.s.model()) if res == sat else None
        self.s.pop()
        return res, data

    def unique_check(self, data):
        """Check whether the base state has a unique (X,R) model."""
        block = Or(
            [self.X[r][c] != data["X"][r][c] for r in range(N) for c in range(N)] +
            [self.R[r][c] != data["R"][r][c] for r in range(N) for c in range(N)]
        )
        self.s.push()
        self.s.add(block)
        res = self.s.check()
        self.s.pop()
        return res

    def claim_expr(self, claim):
        """Z3 predicate for a logical claim (candidate_mark handled separately)."""
        kind = claim["kind"]
        if kind == "digit":
            i = idx_of(claim["cell"]); r, c = rc_of(i)
            return self.X[r][c] == claim["value"]
        if kind == "border":
            a, b = (idx_of(x) for x in claim["cells"])
            ra, ca = rc_of(a); rb, cb = rc_of(b)
            return self.R[ra][ca] != self.R[rb][cb]
        if kind == "same_region":
            idxs = [idx_of(x) for x in claim["cells"]]
            r0, c0 = rc_of(idxs[0])
            return And([self.R[rc_of(i)[0]][rc_of(i)[1]] == self.R[r0][c0] for i in idxs[1:]])
        if kind == "different_region":
            idxs = [idx_of(x) for x in claim["cells"]]
            conds = []
            for ii in range(len(idxs)):
                for jj in range(ii + 1, len(idxs)):
                    ra, ca = rc_of(idxs[ii]); rb, cb = rc_of(idxs[jj])
                    conds.append(self.R[ra][ca] != self.R[rb][cb])
            return And(conds)
        if kind == "candidate_elim":
            i = idx_of(claim["cell"]); r, c = rc_of(i)
            return And([self.X[r][c] != d for d in claim["digits"]])
        raise ValueError("no Z3 expression for claim kind %s" % kind)

    @staticmethod
    def eval_claim_on_data(claim, data):
        """Evaluate a logical claim on a concrete model; returns (truth, detail)."""
        kind = claim["kind"]
        if kind == "digit":
            i = idx_of(claim["cell"]); r, c = rc_of(i)
            actual = data["X"][r][c]
            return actual == claim["value"], "model has %s=%d" % (claim["cell"], actual)
        if kind == "border":
            a, b = (idx_of(x) for x in claim["cells"])
            ra, ca = rc_of(a); rb, cb = rc_of(b)
            va = "ABCDEFGHI"[data["R"][ra][ca]]; vb = "ABCDEFGHI"[data["R"][rb][cb]]
            return va != vb, "model regions: %s in %s, %s in %s" % (claim["cells"][0], va, claim["cells"][1], vb)
        if kind == "same_region":
            idxs = [idx_of(x) for x in claim["cells"]]
            labs = ["ABCDEFGHI"[data["R"][rc_of(i)[0]][rc_of(i)[1]]] for i in idxs]
            return len(set(labs)) == 1, "model region labels " + ",".join(labs)
        if kind == "different_region":
            idxs = [idx_of(x) for x in claim["cells"]]
            labs = ["ABCDEFGHI"[data["R"][rc_of(i)[0]][rc_of(i)[1]]] for i in idxs]
            return len(set(labs)) == len(labs), "model region labels " + ",".join(labs)
        if kind == "candidate_elim":
            i = idx_of(claim["cell"]); r, c = rc_of(i)
            actual = data["X"][r][c]
            return actual not in claim["digits"], "model has %s=%d" % (claim["cell"], actual)
        raise ValueError(kind)


def deep_state_check(norm, timeout_s=60.0):
    """Deep consistency check of the state using the full rule model."""
    if not Z3_AVAILABLE:
        return {"status": "unavailable", "errors": ["z3 not installed"]}
    t0 = time.time()
    try:
        fm = FullModel(norm, timeout_s=timeout_s)
        res, data = fm.check()
    except Exception as e:
        return {"status": "error", "errors": [str(e)], "time_s": round(time.time() - t0, 2)}
    out = {"status": z3_label(res),
           "time_s": round(time.time() - t0, 2)}
    if res == sat:
        out["model"] = FullModel.data_to_json(data)
    elif res == unsat:
        out["errors"] = ["full rule model + state constraints is UNSAT"]
    return out


# ---------------------------------------------------------------------------
# Local claim evaluation
# ---------------------------------------------------------------------------
def evaluate_claim_local(an, claim):
    """Return (status, reason, detail) where status is one of
    entailed / contradiction / unresolved.  Sound local reasoning only."""
    kind = claim["kind"]
    if kind == "digit":
        i = idx_of(claim["cell"])
        val = claim["value"]
        if an.values[i] > 0:
            if an.values[i] == val:
                return "entailed", "already fixed in state: %s=%d" % (claim["cell"], val), {"method": "state"}
            return "contradiction", "state fixes %s=%d, claim says %d" % (claim["cell"], an.values[i], val), {"method": "state"}
        if i in an.forced_values:
            fv = an.forced_values[i]
            if fv == val:
                return "entailed", "forced by clues: %s" % an.forced_value_reasons.get(i, "local clue analysis"), {"method": "local-clue"}
            return "contradiction", "clues force %s=%d, claim says %d (%s)" % (claim["cell"], fv, val, an.forced_value_reasons.get(i, "local clue analysis")), {"method": "local-clue"}
        lc = an.local_candidates[i]
        if val not in lc:
            return "contradiction", "%s=%d is not in the locally possible digits %s" % (claim["cell"], val, sorted(lc)), {"method": "local-candidates"}
        if lc == {val}:
            return "entailed", "%s is the only locally possible digit at %s" % (val, claim["cell"]), {"method": "local-candidates"}
        return "unresolved", "local analysis does not determine %s (local candidates %s)" % (claim["cell"], sorted(lc)), {"local_candidates": sorted(lc)}

    if kind == "border":
        cells = claim["cells"]
        if len(cells) != 2:
            return "contradiction", "border claim must list exactly two cells", {"method": "syntax"}
        a, b = idx_of(cells[0]), idx_of(cells[1])
        if not are_adjacent(a, b):
            return "contradiction", "border claim cells %s,%s are not adjacent" % (cells[0], cells[1]), {"method": "syntax"}
        key = canon_pair(a, b)
        if an.comp_of[a] == an.comp_of[b]:
            return "contradiction", "state already forces %s and %s into the same region" % (cells[0], cells[1]), {"method": "state-region"}
        if key in an.forced_borders:
            return "entailed", "border %s|%s is forced by clue arithmetic" % (cells[0], cells[1]), {"method": "local-clue"}
        if an.forced_different(a, b):
            return "entailed", "state/region rules force %s and %s into different regions" % (cells[0], cells[1]), {"method": "local-region"}
        return "unresolved", "local state does not force a border between %s and %s" % (cells[0], cells[1]), {}

    if kind == "same_region":
        idxs = [idx_of(x) for x in claim["cells"]]
        comps = sorted(set(an.comp_of[i] for i in idxs))
        if len(comps) == 1:
            return "entailed", "all listed cells are in one forced-same component", {"method": "state-region"}
        # contradiction checks
        for ii in range(len(idxs)):
            for jj in range(ii + 1, len(idxs)):
                if an.forced_different(idxs[ii], idxs[jj]):
                    return "contradiction", "state/region rules force %s and %s into different regions" % (cell_of(idxs[ii]), cell_of(idxs[jj])), {"method": "local-region"}
        total = sum(an.comp_size[c] for c in comps)
        if total > 9:
            return "contradiction", "merging these forced-same components would need %d cells (>9)" % total, {"method": "local-region"}
        all_cells = []
        for c in comps:
            all_cells.extend(an.comp_members[c])
        if total == 9 and not is_connected(all_cells):
            return "contradiction", "the only possible 9-cell region would be disconnected", {"method": "local-region"}
        return "unresolved", "same-region claim not decided locally (merged components need %d cells)" % total, {}

    if kind == "different_region":
        idxs = [idx_of(x) for x in claim["cells"]]
        for ii in range(len(idxs)):
            for jj in range(ii + 1, len(idxs)):
                if an.comp_of[idxs[ii]] == an.comp_of[idxs[jj]]:
                    return "contradiction", "%s and %s are already forced into the same region" % (cell_of(idxs[ii]), cell_of(idxs[jj])), {"method": "state-region"}
        all_diff = True
        for ii in range(len(idxs)):
            for jj in range(ii + 1, len(idxs)):
                if not an.forced_different(idxs[ii], idxs[jj]):
                    all_diff = False
                    break
        if all_diff:
            return "entailed", "all pairs are forced into different regions by state/region rules", {"method": "local-region"}
        return "unresolved", "different-region claim not decided locally", {}

    if kind == "candidate_elim":
        i = idx_of(claim["cell"])
        digits = claim["digits"]
        if an.fixed[i] > 0:
            if an.fixed[i] in digits:
                return "contradiction", "%s is fixed/forced to %d, which the claim says is eliminated" % (claim["cell"], an.fixed[i]), {"method": "local"}
            return "entailed", "%s is fixed/forced to %d, so every listed digit is eliminated" % (claim["cell"], an.fixed[i]), {"method": "local"}
        lc = an.local_candidates[i]
        possible = [d for d in digits if d in lc]
        if not possible:
            return "entailed", "all listed digits are outside the locally possible set %s" % sorted(lc), {"method": "local-candidates"}
        return "unresolved", "listed digit(s) %s are still locally possible at %s" % (possible, claim["cell"]), {"local_candidates": sorted(lc)}

    if kind == "candidate_mark":
        i = idx_of(claim["cell"])
        digits = claim["digits"]
        if an.fixed[i] > 0:
            allowed = {an.fixed[i]}
        else:
            allowed = an.local_candidates[i]
        bad = sorted(set(digits) - allowed)
        if bad:
            return "contradiction", "candidate mark at %s includes locally impossible digit(s) %s (locally possible: %s)" % (claim["cell"], bad, sorted(allowed)), {"method": "local-candidates"}
        if not digits:
            return "consistent", "empty working candidate mark (clear); UI-only, no logical necessity claimed", {"method": "ui-only"}
        return "consistent", "all marked digits %s are locally possible at %s; candidate_mark is a UI working mark, not a logical entailment" % (sorted(digits), claim["cell"]), {"method": "ui-only", "local_candidates": sorted(allowed)}

    return "unresolved", "unknown claim kind %r" % kind, {}


# ---------------------------------------------------------------------------
# Claim parsing
# ---------------------------------------------------------------------------
def parse_claims(raw_claims, violations):
    claims = []
    if not isinstance(raw_claims, list):
        violations.append("step.claims must be a list")
        return claims
    if not raw_claims:
        violations.append("step.claims is empty; a step must add information")
    for i, c in enumerate(raw_claims):
        if not isinstance(c, dict):
            violations.append("claim[%d] is not an object" % i)
            continue
        kind = c.get("kind")
        cc = {"index": i, "raw": c, "kind": kind}
        if kind == "digit":
            cell = c.get("cell")
            val = c.get("value")
            if idx_of(cell) is None:
                violations.append("claim[%d]: bad cell %r" % (i, cell))
            if not isinstance(val, int) or not (1 <= val <= 9):
                violations.append("claim[%d]: digit value must be 1..9, got %r" % (i, val))
            cc.update(cell=cell, value=val)
        elif kind == "border":
            cells = c.get("cells")
            if not isinstance(cells, list) or len(cells) != 2 or any(idx_of(x) is None for x in cells):
                violations.append("claim[%d]: border requires exactly two valid cells" % i)
                cells = cells if isinstance(cells, list) else []
            cc.update(cells=list(cells))
        elif kind in ("same_region", "different_region"):
            cells = c.get("cells")
            if not isinstance(cells, list) or len(cells) < 2 or any(idx_of(x) is None for x in cells):
                violations.append("claim[%d]: %s requires a list of at least two valid cells" % (i, kind))
                cells = cells if isinstance(cells, list) else []
            cc.update(cells=list(cells))
        elif kind in ("candidate_elim", "candidate_mark"):
            cell = c.get("cell")
            if idx_of(cell) is None:
                violations.append("claim[%d]: bad cell %r" % (i, cell))
            digits_raw = c.get("digits")
            try:
                digits = _norm_digits(digits_raw)
            except ValueError as e:
                violations.append("claim[%d]: bad digits: %s" % (i, e))
                digits = []
            if len(set(digits)) != len(digits):
                violations.append("claim[%d]: duplicate digits in %r" % (i, digits_raw))
                digits = sorted(set(digits))
            if not digits and kind == "candidate_elim":
                violations.append("claim[%d]: candidate_elim needs at least one digit" % i)
            cc.update(cell=cell, digits=digits)
        else:
            violations.append("claim[%d]: unknown kind %r" % (i, kind))
        claims.append(cc)
    return claims


# ---------------------------------------------------------------------------
# UI ops: parsing, normalization, claim coverage
# ---------------------------------------------------------------------------
LEGAL_COLOR_NAMES = {
    "blue", "purple", "magenta", "green", "grey", "red", "lime", "yellow",
    "orange", "white", "none",
}
REGION_COLORS = set("ABCDEFGHI")
# SKILL palette order: blue, purple, magenta, green, grey, red, lime, yellow,
# orange, white; A..I are aliases for the first nine.
COLOR_PALETTE = {
    "blue": 0, "purple": 1, "magenta": 2, "green": 3, "grey": 4,
    "red": 5, "lime": 6, "yellow": 7, "orange": 8, "white": 9,
    "A": 0, "B": 1, "C": 2, "D": 3, "E": 4, "F": 5, "G": 6, "H": 7, "I": 8,
}
PALETTE_NAMES = ["blue", "purple", "magenta", "green", "grey", "red",
                 "lime", "yellow", "orange", "white"]


def _color_key(color):
    """Canonical palette index for an allowed color (or None)."""
    return COLOR_PALETTE.get(color)


def _color_class(color):
    """Classify a K color token against the sudoku-coach SKILL palette."""
    if color in REGION_COLORS or color in LEGAL_COLOR_NAMES:
        return "ok"
    # compatibility: single-letter aliases (e.g. a/b in early probes) are accepted
    # with a warning; multi-char labels such as C2/B2/I2a are NOT legal.
    if len(color) == 1 and color.isalpha():
        return "compat"
    return "bad"


def _parse_grid_token(tok):
    """Return 81-char flat string for 'row/row/...' or an 81-char token; else None."""
    s = tok.strip()
    if "/" in s:
        rows = s.split("/")
        if len(rows) != 9 or any(len(r) != 9 for r in rows):
            return None
        return "".join(rows)
    if len(s) == 81:
        return s
    return None


def parse_ui_ops(raw_ops):
    """Parse F/C/K/B operations using the sudoku-coach SKILL syntax.

    Supported forms:
      F r7c1=1 | F <81-char grid / 9 rows joined by '/'> | multiple assignments
      C r1c1=123 | C a1=129 | multiple assignments
      K A=r1c1,r1c2 | K r1c1=red | K none=r1c1 | K <81-char region map>
      B r7c1|r7c2 ... | B <81-char region map> | B clear
    Cells may be rNcM or short a1..i9.  Maps are 9 rows joined by '/'.
    """
    errors = []
    warnings = []
    warn_once = set()
    parsed = {
        "F": {},            # idx -> digit (0 = clear)
        "C": {},            # idx -> set(digits)
        "K": {},            # color -> list of idx (order preserved)
        "B": set(),         # canonical adjacent pairs
        "B_clear": False,
    }
    op_records = []
    if raw_ops is None:
        raw_ops = []
    if not isinstance(raw_ops, list):
        return parsed, op_records, ["step.ui_ops must be a list"], warnings

    def check_color(color, oi):
        c = color.strip()
        if not c or not re.fullmatch(r"[^\s=,|]+", c):
            errors.append("ui_ops[%d] K: bad color %r" % (oi, color))
            return None
        cls = _color_class(c)
        if cls == "bad":
            errors.append("ui_ops[%d] K: illegal color label %r (allowed: A..I, blue/purple/magenta/green/grey/red/lime/yellow/orange/white/none)" % (oi, c))
            return None
        if cls == "compat" and c not in warn_once:
            warn_once.add(c)
            warnings.append("ui_ops[%d] K: non-standard single-letter color %r accepted for compatibility" % (oi, c))
        return c

    for oi, op in enumerate(raw_ops):
        if not isinstance(op, dict):
            errors.append("ui_ops[%d]: not an object" % oi)
            continue
        cmd = op.get("cmd")
        script = op.get("script", "")
        if cmd not in ("F", "C", "K", "B"):
            errors.append("ui_ops[%d]: unknown cmd %r" % (oi, cmd))
            continue
        if not isinstance(script, str):
            errors.append("ui_ops[%d]: script must be a string" % oi)
            continue
        tokens = script.split()
        if not tokens:
            errors.append("ui_ops[%d]: empty script" % oi)
            continue
        rec = {"cmd": cmd, "script": script, "tokens": tokens}
        op_records.append(rec)

        if cmd == "F":
            for tok in tokens:
                if "/" in tok or ("=" not in tok and len(tok) in (81,)):
                    flat = _parse_grid_token(tok)
                    if flat is None or any(ch not in "0123456789." for ch in flat):
                        errors.append("ui_ops[%d] F: bad grid token %r" % (oi, tok))
                        continue
                    for i, ch in enumerate(flat):
                        val = 0 if ch == "." else int(ch)
                        if i in parsed["F"] and parsed["F"][i] != val:
                            warnings.append("ui_ops[%d] F: %s set twice; last wins" % (oi, cell_of(i)))
                        parsed["F"][i] = val
                    continue
                m = re.fullmatch(r"([^=]+)=([0-9]?)", tok)
                if not m:
                    errors.append("ui_ops[%d] F: bad token %r" % (oi, tok))
                    continue
                cell, d = m.group(1), m.group(2)
                i = idx_of(cell)
                if i is None:
                    errors.append("ui_ops[%d] F: bad cell %r" % (oi, cell))
                    continue
                val = 0 if d == "" else int(d)
                if i in parsed["F"] and parsed["F"][i] != val:
                    warnings.append("ui_ops[%d] F: %s set twice; last wins" % (oi, cell_of(i)))
                parsed["F"][i] = val
        elif cmd == "C":
            for tok in tokens:
                if "=" not in tok:
                    errors.append("ui_ops[%d] C: bad token %r" % (oi, tok))
                    continue
                cell, ds = tok.split("=", 1)
                i = idx_of(cell)
                if i is None:
                    errors.append("ui_ops[%d] C: bad cell %r" % (oi, cell))
                    continue
                ds2 = ds.replace(",", "")
                if ds2 and not re.fullmatch(r"[1-9]+", ds2):
                    errors.append("ui_ops[%d] C: bad digits %r" % (oi, ds))
                    continue
                digits = sorted(set(int(ch) for ch in ds2))
                if i in parsed["C"] and parsed["C"][i] != set(digits):
                    warnings.append("ui_ops[%d] C: %s set twice; last wins" % (oi, cell_of(i)))
                parsed["C"][i] = set(digits)
        elif cmd == "K":
            for tok in tokens:
                if "=" not in tok:
                    # region map form (9 rows joined by '/', or 81 chars)
                    flat = _parse_grid_token(tok)
                    if flat is None or any(ch not in "ABCDEFGHIabcdefghi.0" for ch in flat):
                        errors.append("ui_ops[%d] K: bad token %r (expected color=cells or region map)" % (oi, tok))
                        continue
                    for i, ch in enumerate(flat):
                        if ch in ".0":
                            continue
                        color = ch.upper()
                        parsed["K"].setdefault(color, [])
                        if i not in parsed["K"][color]:
                            parsed["K"][color].append(i)
                    continue
                left, right = tok.split("=", 1)
                li = idx_of(left)
                if li is not None:
                    # transposed form K <cell>=<color>
                    color = check_color(right, oi)
                    if color is None:
                        continue
                    parsed["K"].setdefault(color, [])
                    if li not in parsed["K"][color]:
                        parsed["K"][color].append(li)
                    continue
                color = check_color(left, oi)
                if color is None:
                    continue
                cells = []
                ok = True
                for part in right.split(","):
                    i = idx_of(part)
                    if i is None:
                        errors.append("ui_ops[%d] K: bad cell %r" % (oi, part))
                        ok = False
                        break
                    cells.append(i)
                if not ok:
                    continue
                if not cells:
                    errors.append("ui_ops[%d] K: color %r has no cells" % (oi, color))
                    continue
                if len(set(cells)) != len(cells):
                    errors.append("ui_ops[%d] K: duplicate cell in color %r" % (oi, color))
                    continue
                parsed["K"].setdefault(color, [])
                for i in cells:
                    if i not in parsed["K"][color]:
                        parsed["K"][color].append(i)
        elif cmd == "B":
            for tok in tokens:
                if tok == "clear":
                    parsed["B_clear"] = True
                    warnings.append("ui_ops[%d] B: 'clear' is accepted syntactically but not modelled in step validation" % oi)
                    continue
                if "|" in tok:
                    a_s, b_s = tok.split("|", 1)
                    a, b = idx_of(a_s), idx_of(b_s)
                    if a is None or b is None:
                        errors.append("ui_ops[%d] B: bad cells in %r" % (oi, tok))
                        continue
                    if not are_adjacent(a, b):
                        errors.append("ui_ops[%d] B: cells in %r are not adjacent" % (oi, tok))
                        continue
                    parsed["B"].add(canon_pair(a, b))
                    continue
                # region map form
                flat = _parse_grid_token(tok)
                if flat is None or any(ch not in "ABCDEFGHIabcdefghi.0" for ch in flat):
                    errors.append("ui_ops[%d] B: bad token %r (expected cells|cells or region map)" % (oi, tok))
                    continue
                for r in range(N):
                    for c in range(N):
                        a = r * N + c
                        ca = flat[a]
                        for dr, dc in ((1, 0), (0, 1)):
                            rr, cc = r + dr, c + dc
                            if rr < N and cc < N:
                                b = rr * N + cc
                                cb = flat[b]
                                if ca in ".0" or cb in ".0":
                                    continue
                                if ca.upper() != cb.upper():
                                    parsed["B"].add(canon_pair(a, b))
    # S7 note: A..I and the named colours are two spellings of the same palette.
    # Warn (but do not fail) when one step uses two labels that render identically
    # for different groups; lead's UI would paint them in the same colour.
    keys = {}
    for color in parsed["K"]:
        if color == "none":
            continue
        key = _color_key(color)
        if key is not None:
            keys.setdefault(key, []).append(color)
    for key, labels in keys.items():
        if len(labels) > 1:
            warnings.append("K: color labels %s all map to the same palette colour %r; different groups may render identically" % (labels, PALETTE_NAMES[key]))
    return parsed, op_records, errors, warnings


def validate_ui_ops(an, claims, parsed, op_records, state_norm):
    """Validate UI ops syntax/coverage/consistency against state + claims.
    Returns (errors, warnings, normalized_ops)."""
    errors = []
    warnings = []
    norm_ops = []

    # Effective merged same-region DSU: state same closure + same_region claims
    merged = an.dsu.copy()
    same_claims = []
    for c in claims:
        if c.get("kind") == "same_region" and not c.get("_malformed"):
            idxs = [idx_of(x) for x in c["cells"]]
            if len(idxs) >= 2:
                same_claims.append((c["index"], idxs))
                for x in idxs[1:]:
                    merged.union(idxs[0], x)

    # Effective diff pairs: state + claims
    diff_pairs = set(state_norm["different_region"]) | set(state_norm["borders"])
    border_claims = set()
    diff_claims = []
    for c in claims:
        k = c.get("kind")
        if k == "border" and len(c.get("cells", [])) == 2:
            a, b = idx_of(c["cells"][0]), idx_of(c["cells"][1])
            if a is not None and b is not None:
                pair = canon_pair(a, b)
                if are_adjacent(a, b):
                    border_claims.add(pair)
                    diff_pairs.add(pair)
        elif k == "different_region" and "cells" in c:
            idxs = [idx_of(x) for x in c["cells"] if idx_of(x) is not None]
            if len(idxs) == len(c["cells"]) and len(idxs) >= 2:
                diff_claims.append((c["index"], idxs))
                for ii in range(len(idxs)):
                    for jj in range(ii + 1, len(idxs)):
                        diff_pairs.add(canon_pair(idxs[ii], idxs[jj]))

    # Build effective value map: state values + digit claims
    vals = {i: an.values[i] for i in range(CELLS) if an.values[i] > 0}
    digit_claims = {}
    for c in claims:
        if c.get("kind") == "digit" and "cell" in c:
            i = idx_of(c["cell"])
            if i is not None and isinstance(c.get("value"), int):
                digit_claims[i] = c["value"]

    # ---- K consistency ----
    # 'none' means "clear color" in the SKILL; it is not a region color and is
    # not used for coverage/consistency of same-region groups.
    color_groups = {c: cells for c, cells in parsed["K"].items() if c != "none"}
    color_of_cell = {}
    for color, cells in color_groups.items():
        for i in cells:
            key = _color_key(color) if color != "none" else None
            if i in color_of_cell and color_of_cell[i] != key:
                errors.append("K: cell %s assigned to multiple colors (%r and %r)" % (cell_of(i), color_of_cell[i], color))
            color_of_cell[i] = key if key is not None else color
    # each color group must be within one merged-same component
    for color, cells in color_groups.items():
        roots = set(merged.find(i) for i in cells)
        if len(roots) > 1:
            errors.append("K color %r includes cells that are not proven to share a region by state+same_region claims: %s" % (color, [cell_of(i) for i in cells]))
        # and must not contain a known different pair
        for ii in range(len(cells)):
            for jj in range(ii + 1, len(cells)):
                if canon_pair(cells[ii], cells[jj]) in diff_pairs:
                    errors.append("K color %r puts a known different_region/border pair (%s,%s) in one color" % (color, cell_of(cells[ii]), cell_of(cells[jj])))
    # two different colors must not share a merged-same component
    color_roots = {}
    for color, cells in color_groups.items():
        ckey = _color_key(color) or color
        for i in cells:
            root = merged.find(i)
            if root in color_roots and color_roots[root] != ckey:
                errors.append("K: cells in one forced-same region have different colors (%r via %s, %r)" % (color_roots[root], cell_of(i), color))
            color_roots[root] = ckey

    # R-2: A..I and the named colours are aliases of the same palette index.
    # If two different proven-same groups are painted with the same actual
    # palette colour (e.g. A=... and blue=...), the UI renders them identically
    # even though the labels differ -> reject (error), not just a warning.
    palette_groups = {}
    for color, cells in color_groups.items():
        key = _color_key(color)
        if key is None:
            key = color
        palette_groups.setdefault(key, []).append((color, cells))
    for key, entries in palette_groups.items():
        if len(entries) > 1:
            roots = set()
            for color, cells in entries:
                for i in cells:
                    roots.add(merged.find(i))
            if len(roots) > 1:
                pname = PALETTE_NAMES[key] if isinstance(key, int) and 0 <= key < len(PALETTE_NAMES) else key
                errors.append("K: different same-region groups use the same actual palette colour %r via labels %s; UI would paint them identically" % (pname, [c for c, _ in entries]))

    # ---- B consistency ----
    state_borders = set(state_norm["borders"])
    for pair in parsed["B"]:
        a, b = pair
        if merged.find(a) == merged.find(b):
            errors.append("B: border %s|%s conflicts with forced-same region (state/claims)" % (cell_of(a), cell_of(b)))
        elif pair in state_borders or pair in border_claims:
            pass
        elif an.forced_different(a, b) or canon_pair(a, b) in an.forced_borders:
            pass  # logically known border even if not in state/claims
        else:
            errors.append("B: border %s|%s is not supported by state, border claims, or local clue/region deductions" % (cell_of(a), cell_of(b)))

    # ---- F consistency ----
    for i, val in parsed["F"].items():
        if val == 0:
            if i in digit_claims or i in vals:
                errors.append("F: clearing %s conflicts with a fixed/claimed digit" % cell_of(i))
            continue
        if i in digit_claims:
            if digit_claims[i] != val:
                errors.append("F: %s=%d conflicts with digit claim %s=%d" % (cell_of(i), val, cell_of(i), digit_claims[i]))
        elif i in vals:
            if vals[i] != val:
                errors.append("F: %s=%d conflicts with state value %d" % (cell_of(i), val, vals[i]))
        elif i in an.forced_values:
            if an.forced_values[i] != val:
                errors.append("F: %s=%d conflicts with local clue-forced value %d" % (cell_of(i), val, an.forced_values[i]))
        else:
            errors.append("F: setting %s=%d is not backed by a digit claim or existing state value" % (cell_of(i), val))
        if val not in an.local_candidates[i]:
            errors.append("F: %s=%d is not locally possible (candidates %s)" % (cell_of(i), val, sorted(an.local_candidates[i])))

    # ---- C consistency ----
    for i, digits in parsed["C"].items():
        allowed = an.local_candidates[i] if not an.fixed[i] else {an.fixed[i]}
        bad = sorted(set(digits) - allowed)
        if bad:
            errors.append("C: candidates at %s include impossible digit(s) %s (locally possible: %s)" % (cell_of(i), bad, sorted(allowed)))

    # ---- claim coverage ----
    for c in claims:
        k = c.get("kind")
        i = c.get("index")
        if k == "digit":
            cell = c.get("cell"); val = c.get("value")
            ci = idx_of(cell)
            if ci not in parsed["F"]:
                errors.append("coverage: digit claim[%d] %s=%r has no F op" % (i, cell, val))
            elif parsed["F"][ci] != val:
                errors.append("coverage: F op for %s sets %r but digit claim[%d] says %r" % (cell, parsed["F"][ci], i, val))
        elif k == "border":
            cells = c.get("cells", [])
            if len(cells) == 2:
                pair = canon_pair(idx_of(cells[0]), idx_of(cells[1]))
                if pair not in parsed["B"]:
                    errors.append("coverage: border claim[%d] %s|%s has no B op" % (i, cells[0], cells[1]))
        elif k == "same_region":
            cells = c.get("cells", [])
            idxs = [idx_of(x) for x in cells if idx_of(x) is not None]
            covered = False
            for color, group in color_groups.items():
                if all(x in group for x in idxs):
                    covered = True
                    break
            if not covered:
                errors.append("coverage: same_region claim[%d] %s has no K op coloring all listed cells with one color" % (i, cells))
        elif k == "different_region":
            cells = c.get("cells", [])
            idxs = [idx_of(x) for x in cells if idx_of(x) is not None]
            for ii in range(len(idxs)):
                for jj in range(ii + 1, len(idxs)):
                    a, b = idxs[ii], idxs[jj]
                    if are_adjacent(a, b):
                        pair = canon_pair(a, b)
                        if pair not in parsed["B"]:
                            errors.append("coverage: adjacent different_region claim[%d] %s|%s has no B op" % (i, cell_of(a), cell_of(b)))
                    else:
                        ca = color_of_cell.get(a); cb = color_of_cell.get(b)
                        if not (ca is not None and cb is not None and ca != cb):
                            errors.append("coverage: non-adjacent different_region claim[%d] (%s,%s) is not shown by different K colors" % (i, cell_of(a), cell_of(b)))
        elif k == "candidate_mark":
            cell = c.get("cell"); ci = idx_of(cell); digits = c.get("digits", [])
            if ci not in parsed["C"]:
                errors.append("coverage: candidate_mark claim[%d] %s=%s has no C op" % (i, cell, "".join(map(str, digits))))
            elif parsed["C"][ci] != set(digits):
                errors.append("coverage: C op at %s is %s but candidate_mark claim[%d] says %s" % (cell, "".join(map(str, sorted(parsed["C"][ci]))), i, "".join(map(str, digits))))
        elif k == "candidate_elim":
            cell = c.get("cell"); ci = idx_of(cell); digits = set(c.get("digits", []))
            if ci in parsed["C"]:
                overlap = sorted(digits & parsed["C"][ci])
                if overlap:
                    errors.append("coverage: C op at %s still includes eliminated digit(s) %s from candidate_elim claim[%d]" % (cell, overlap, i))
            elif ci in an.candidates:
                remaining = sorted(an.candidates[ci] - digits)
                errors.append("coverage: candidate_elim claim[%d] at %s has existing candidates %s and no C op updating them (expected %s)" % (i, cell, sorted(an.candidates[ci]), remaining))
            else:
                warnings.append("candidate_elim claim[%d] at %s has no C op; no existing candidate display to update" % (i, cell))

    # ---- normalized ops for lead/UI ----
    for rec in op_records:
        cmd = rec["cmd"]
        if cmd == "F":
            toks = []
            for tok in rec["tokens"]:
                m = re.fullmatch(r"([rR][1-9][cC][1-9])=([0-9]?)", tok)
                if m:
                    i = idx_of(m.group(1))
                    toks.append("%s=%s" % (cell_of(i), m.group(2) if m.group(2) else "0"))
            if toks:
                norm_ops.append({"cmd": "F", "script": " ".join(toks)})
        elif cmd == "C":
            toks = []
            for tok in rec["tokens"]:
                if "=" in tok:
                    cell, _ = tok.split("=", 1)
                    i = idx_of(cell)
                    if i is not None:
                        ds = "".join(str(d) for d in sorted(parsed["C"].get(i, set())))
                        toks.append("%s=%s" % (cell_of(i), ds))
            if toks:
                norm_ops.append({"cmd": "C", "script": " ".join(toks)})
        elif cmd == "K":
            toks = []
            for tok in rec["tokens"]:
                if "=" in tok:
                    color, cellstr = tok.split("=", 1)
                    cells = []
                    ok = True
                    for part in cellstr.split(","):
                        i = idx_of(part)
                        if i is None:
                            ok = False
                            break
                        cells.append(i)
                    if ok and cells and color not in [t.split("=", 1)[0] for t in toks]:
                        toks.append("%s=%s" % (color, ",".join(cell_of(i) for i in cells)))
            if toks:
                norm_ops.append({"cmd": "K", "script": " ".join(toks)})
        elif cmd == "B":
            toks = []
            for tok in rec["tokens"]:
                if "|" in tok:
                    a_s, b_s = tok.split("|", 1)
                    a, b = idx_of(a_s), idx_of(b_s)
                    if a is not None and b is not None and are_adjacent(a, b):
                        pair = canon_pair(a, b)
                        toks.append("%s|%s" % (cell_of(pair[0]), cell_of(pair[1])))
            if toks:
                norm_ops.append({"cmd": "B", "script": " ".join(toks)})
    return errors, warnings, norm_ops


# ---------------------------------------------------------------------------
# Step check orchestration
# ---------------------------------------------------------------------------
def _load_step(path, wait_s=0.0):
    """Load a step JSON; optionally poll until it appears."""
    deadline = time.time() + max(0.0, wait_s)
    while True:
        if os.path.exists(path):
            try:
                with open(path, "r", encoding="utf-8") as f:
                    return json.load(f), None
            except Exception as e:
                return None, "failed to parse step JSON: %s" % e
        if time.time() >= deadline:
            return None, "step file not found: %s" % path
        time.sleep(0.5)


def check_step(step_path, state_path=DEFAULT_STATE, deep=False, oracle=False,
               timeout_s=60.0, no_z3=False, wait_s=0.0, step_raw=None):
    t_start = time.time()
    violations = []
    warnings = []
    out = {
        "ok": False,
        "entailed": False,
        "violations": violations,
        "warnings": warnings,
        "claims": [],
        "mode": {"oracle": bool(oracle), "deep": bool(deep), "no_z3": bool(no_z3)},
    }

    # ---- state ----
    if not os.path.exists(state_path):
        violations.append("state file not found: %s (run init first)" % state_path)
        out["error"] = "state_file_missing"
        return out
    try:
        raw_state = json.load(open(state_path, "r", encoding="utf-8"))
    except Exception as e:
        violations.append("cannot parse state: %s" % e)
        out["error"] = "state_parse_error"
        return out
    norm, nerr, nwarn = normalize_state(raw_state)
    warnings.extend("state: " + w for w in nwarn)
    violations.extend("state: " + e for e in nerr)
    if norm is None:
        out["state"] = {"ok": False, "errors": nerr, "warnings": nwarn}
        return out

    an, sres = analyze_state(norm, deep=False, timeout_s=timeout_s)
    local_state_ok = sres["ok"]
    for e in an.errors:
        violations.append("state: " + e)
    warnings.extend("state: " + w for w in an.warnings)
    out["state"] = {
        "ok": local_state_ok,
        "version": norm["version"],
        "accepted_steps": len(norm["accepted_steps"]),
        "errors": an.errors,
        "warnings": an.warnings,
        "notes": an.notes,
        "stats": sres["stats"],
        "derived": sres["derived"],
        "consistency": "local",
        "deep": None,
    }

    # ---- step load/parse ----
    if step_raw is None:
        step, err = _load_step(step_path, wait_s=wait_s)
        if err:
            violations.append(err)
            out["error"] = "step_not_found" if "not found" in err else "step_parse_error"
            return out
    else:
        step = step_raw
    if not isinstance(step, dict):
        violations.append("step JSON is not an object")
        out["error"] = "step_not_object"
        return out
    out["step"] = {"path": step_path, "step": step.get("step"), "title": step.get("title")}

    # ---- based_on ----
    bo = step.get("based_on", {})
    bo_ok = True
    bo_issues = []
    if isinstance(bo, dict):
        sv = bo.get("state_version")
        sa = bo.get("accepted_steps")
        if sv is not None and sv != norm["version"]:
            bo_ok = False
            bo_issues.append("based_on.state_version=%r but current state version=%d" % (sv, norm["version"]))
        if sa is not None and sa != len(norm["accepted_steps"]):
            bo_ok = False
            bo_issues.append("based_on.accepted_steps=%r but current state has %d accepted steps" % (sa, len(norm["accepted_steps"])))
    else:
        bo_ok = False
        bo_issues.append("based_on must be an object")
    out["based_on"] = {"ok": bo_ok, "issues": bo_issues}
    if not bo_ok:
        warnings.extend("based_on mismatch: " + x for x in bo_issues)

    # ---- claims parse ----
    claims = parse_claims(step.get("claims", []), violations)
    # record malformed claims in output too
    for c in claims:
        out["claims"].append({
            "index": c["index"],
            "kind": c.get("kind"),
            "status": "unproven",
            "reason": "not evaluated yet",
            "proof_method": None,
        })

    # ---- local evaluation ----
    local_status = {}
    local_detail = {}
    for k, c in enumerate(claims):
        if c.get("kind") not in ("digit", "border", "same_region", "different_region", "candidate_elim", "candidate_mark"):
            local_status[k] = ("unproven", "malformed or unknown claim", {})
            continue
        # sanity: cells well-formed before evaluating
        malformed = False
        if c["kind"] in ("border", "same_region", "different_region"):
            for x in c.get("cells", []):
                if idx_of(x) is None:
                    malformed = True
        if c["kind"] in ("digit", "candidate_elim", "candidate_mark"):
            if idx_of(c.get("cell")) is None:
                malformed = True
        if malformed:
            local_status[k] = ("unproven", "malformed claim", {})
            continue
        st, reason, detail = evaluate_claim_local(an, c)
        local_status[k] = (st, reason, detail)
        local_detail[k] = detail

    # ---- decide whether Z3 is needed ----
    unresolved = [k for k, c in enumerate(claims)
                  if c.get("kind") != "candidate_mark" and local_status.get(k, ("unproven",))[0] == "unresolved"]
    need_z3 = (len(unresolved) > 0) or deep
    z3_info = {"used": False, "available": Z3_AVAILABLE}
    if need_z3 and no_z3:
        warnings.append("--no-z3 given; unresolved claims are reported as unproven")
    elif need_z3 and not Z3_AVAILABLE:
        warnings.append("z3 is not available; unresolved claims are reported as unproven")
    elif need_z3 and local_state_ok:
        z3_info["used"] = True
        t0 = time.time()
        try:
            fm = FullModel(norm, timeout_s=timeout_s)
        except Exception as e:
            fm = None
            z3_info["error"] = str(e)
            warnings.append("could not build full model: %s" % e)
        if fm is not None:
            # base consistency
            base_res, base_data = fm.check()
            z3_info["base_status"] = z3_label(base_res)
            z3_info["base_time_s"] = round(time.time() - t0, 2)
            if base_res == unsat:
                out["state"]["consistency"] = "unsat"
                out["state"]["ok"] = False
                violations.append("state: full rule model + state constraints is UNSAT (deep consistency failed)")
                # claims based on an inconsistent state are not accepted
                for c in claims:
                    if c["kind"] != "candidate_mark":
                        local_status[c["index"]] = ("unproven", "state is UNSAT under full rules", {"method": "z3"})
                base_data = None
            elif base_res == sat:
                out["state"]["consistency"] = "sat"
                z3_info["base_model"] = FullModel.data_to_json(base_data)
                if deep and fm is not None:
                    # also report uniqueness of the base state
                    t1 = time.time()
                    uniq_res = fm.unique_check(base_data)
                    z3_info["base_unique"] = True if uniq_res == unsat else (False if uniq_res == sat else None)
                    z3_info["unique_time_s"] = round(time.time() - t1, 2)

                # For each unresolved (or all claims when deep): try per-claim checks.
                z3_status = {}
                to_check = list(range(len(claims))) if deep else unresolved
                for k in to_check:
                    c = claims[k]
                    if c.get("kind") == "candidate_mark":
                        continue
                    if c.get("kind") not in ("digit", "border", "same_region", "different_region", "candidate_elim"):
                        continue
                    try:
                        P = fm.claim_expr(c)
                    except Exception as e:
                        z3_status[k] = ("unproven", "cannot translate claim to Z3: %s" % e, {})
                        continue
                    # 1) state & not P
                    tneg = time.time()
                    res_neg, data_neg = fm.check(extra=lambda X, R, P=P: Not(P))
                    if res_neg == unsat:
                        z3_status[k] = ("entailed", "Z3: state AND not-claim is UNSAT", {"method": "z3", "query": "state & not claim", "time_s": round(time.time() - tneg, 2)})
                        continue
                    # 2) state & P
                    tpos = time.time()
                    res_pos, data_pos = fm.check(extra=lambda X, R, P=P: P)
                    if res_pos == unsat:
                        detail = {"method": "z3", "query": "state & claim", "time_s": round(time.time() - tpos, 2)}
                        if res_neg == sat and data_neg is not None:
                            detail["counterexample"] = FullModel.data_to_json(data_neg)
                        z3_status[k] = ("contradiction", "Z3: state AND claim is UNSAT (claim contradicts state)", detail)
                    elif res_pos == sat and res_neg == sat:
                        detail = {"method": "z3", "query": "both", "time_s": round(time.time() - tpos, 2)}
                        if data_neg is not None:
                            detail["counterexample"] = FullModel.data_to_json(data_neg)
                        if data_pos is not None:
                            detail["witness"] = FullModel.data_to_json(data_pos)
                        z3_status[k] = ("consistent", "Z3: both claim and not-claim are satisfiable with state (possible but not entailed)", detail)
                    elif res_neg == unknown or res_pos == unknown:
                        z3_status[k] = ("unproven", "Z3 returned unknown (timeout) for claim", {"method": "z3"})
                    else:
                        z3_status[k] = ("unproven", "Z3 could not decide claim", {"method": "z3"})

                # fallback: if some claims remain unknown/unresolved, try unique-base-model evaluation
                still_unknown = []
                for k in (unresolved if not deep else [k for k in range(len(claims)) if claims[k].get("kind") != "candidate_mark"]):
                    if k in z3_status and z3_status[k][0] in ("entailed", "contradiction", "consistent"):
                        continue
                    still_unknown.append(k)
                if still_unknown:
                    t1 = time.time()
                    uniq_res = fm.unique_check(base_data)
                    z3_info["base_unique"] = True if uniq_res == unsat else (False if uniq_res == sat else None)
                    z3_info["unique_time_s"] = round(time.time() - t1, 2)
                    if uniq_res == unsat:
                        for k in still_unknown:
                            c = claims[k]
                            ev, detail = FullModel.eval_claim_on_data(c, base_data)
                            if ev:
                                z3_status[k] = ("entailed", "Z3: base state has a unique model and the claim holds in it (%s)" % detail, {"method": "z3-unique-base", "detail": detail})
                            else:
                                z3_status[k] = ("contradiction", "Z3: base state has a unique model and the claim fails in it (%s)" % detail, {"method": "z3-unique-base", "detail": detail, "counterexample": FullModel.data_to_json(base_data)})

                for k, (st, reason, detail) in z3_status.items():
                    z3_info.setdefault("claims", {})[str(k)] = {"status": st, "reason": reason}
                    # deep mode: compare with local; always prefer a decided Z3 result if local was unresolved
                    if local_status.get(k, ("unresolved",))[0] == "unresolved":
                        local_status[k] = (st, reason, detail)
                    elif deep:
                        lst = local_status[k][0]
                        # if local and Z3 disagree, be conservative and flag
                        if lst in ("entailed", "contradiction") and st in ("entailed", "contradiction") and lst != st:
                            warnings.append("claim[%d]: local status %s disagrees with Z3 status %s; marking unproven" % (k, lst, st))
                            local_status[k] = ("unproven", "local/Z3 disagreement (local=%s, z3=%s)" % (lst, st), {"method": "conflict"})
                            violations.append("claim[%d]: internal disagreement between local and Z3 reasoning" % k)
                        elif lst == "unresolved" or lst == "unproven":
                            local_status[k] = (st, reason, detail)
                        elif st == "unproven":
                            pass
                        else:
                            # keep local status; augment detail
                            local_status[k] = (local_status[k][0], local_status[k][1], dict(local_status[k][2], z3_checked=True))
                    elif local_status.get(k, ("unresolved",))[0] not in ("entailed", "contradiction"):
                        local_status[k] = (st, reason, detail)
            elif base_res == unknown:
                out["state"]["consistency"] = "unknown"
                warnings.append("base state check returned unknown (timeout); unresolved claims may remain unproven")
                for k in unresolved:
                    local_status[k] = ("unproven", "base state satisfiability is unknown (timeout)", {"method": "z3"})
            z3_info["total_time_s"] = round(time.time() - t0, 2)
        out["state"]["deep"] = z3_info
    elif need_z3 and not local_state_ok:
        warnings.append("state has local errors; full Z3 check skipped")

    # ---- assemble claims ----
    claim_out = []
    all_logical_entailed = True
    any_unproven = False
    any_contradiction = False
    logical_count = 0
    for k, c in enumerate(claims):
        st, reason, detail = local_status.get(k, ("unproven", "not evaluated", {}))
        if st == "unresolved":
            st = "unproven"
            reason = "not decided locally and Z3 fallback was not used/available: " + str(reason)
            detail = detail if isinstance(detail, dict) else {}
            detail = dict(detail, method=(detail.get("method") or "local") + "+unresolved")
        # candidate_mark never counts as logical entailment
        if c.get("kind") == "candidate_mark":
            if st not in ("consistent", "entailed"):
                any_unproven = any_unproven or st == "unproven"
                any_contradiction = any_contradiction or st == "contradiction"
        else:
            logical_count += 1
            if st != "entailed":
                all_logical_entailed = False
                if st == "unproven" or st == "unresolved":
                    any_unproven = True
                if st == "contradiction":
                    any_contradiction = True
        entry = {
            "index": k,
            "kind": c.get("kind"),
            "status": st,
            "reason": reason,
            "proof_method": detail.get("method") if isinstance(detail, dict) else None,
        }
        if isinstance(detail, dict):
            for key in ("counterexample", "witness", "local_candidates", "detail"):
                if key in detail:
                    entry[key] = detail[key]
        # include basic claim info
        for key in ("cell", "value", "cells", "digits"):
            if key in c:
                entry[key] = c[key]
        claim_out.append(entry)
        if st in ("contradiction", "unproven", "consistent"):
            if c.get("kind") != "candidate_mark" or st != "consistent":
                if c.get("kind") == "candidate_mark" and st == "consistent":
                    pass
                else:
                    violations.append("claim[%d] %s: status=%s: %s" % (k, c.get("kind"), st, reason))
    out["claims"] = claim_out

    # candidate_mark consistency: must be consistent; not a logical entitlement
    candidate_marks_ok = all(
        (c.get("kind") != "candidate_mark") or (local_status.get(k, ("unproven",))[0] in ("consistent", "entailed"))
        for k, c in enumerate(claims)
    )
    if logical_count == 0:
        warnings.append("step has no logical (non-UI) claims; candidate_mark alone is only a UI working mark, so entailed=false")
    if logical_count > 0 and not any_unproven and not any_contradiction and all_logical_entailed and candidate_marks_ok:
        entailed = True
    else:
        entailed = False
    out["entailed"] = bool(entailed)

    # ---- ui_ops ----
    parsed_ops, op_records, ui_parse_errors, ui_parse_warnings = parse_ui_ops(step.get("ui_ops", []))
    violations.extend("ui_ops: " + e for e in ui_parse_errors)
    warnings.extend("ui_ops: " + w for w in ui_parse_warnings)
    ui_errors, ui_warnings, norm_ops = validate_ui_ops(an, claims, parsed_ops, op_records, norm)
    violations.extend("ui_ops: " + e for e in ui_errors)
    warnings.extend("ui_ops: " + w for w in ui_warnings)
    out["ui_ops"] = {
        "ok": len(ui_parse_errors) == 0 and len(ui_errors) == 0,
        "errors": ui_parse_errors + ui_errors,
        "warnings": ui_parse_warnings + ui_warnings,
        "normalized": norm_ops,
        "parsed": {
            "F": {cell_of(i): v for i, v in sorted(parsed_ops["F"].items())},
            "C": {cell_of(i): "".join(map(str, sorted(v))) for i, v in sorted(parsed_ops["C"].items())},
            "K": {c: [cell_of(i) for i in cells] for c, cells in parsed_ops["K"].items()},
            "B": ["%s|%s" % (cell_of(a), cell_of(b)) for a, b in sorted(parsed_ops["B"])],
        },
    }

    # ---- advances ----
    new_values = []
    new_same = []
    new_diff = []
    new_borders = []
    new_elim = []
    new_cands = []
    for c in claims:
        k = c.get("kind")
        if k == "digit":
            i = idx_of(c["cell"])
            if an.values[i] == 0 and an.values[i] != c["value"]:
                new_values.append((cell_of(i), c["value"]))
        elif k == "border":
            a, b = idx_of(c["cells"][0]), idx_of(c["cells"][1])
            pair = canon_pair(a, b)
            if pair not in set(norm["borders"]) and pair not in set(norm["different_region"]):
                new_borders.append((cell_of(pair[0]), cell_of(pair[1])))
        elif k == "same_region":
            idxs = [idx_of(x) for x in c["cells"]]
            if len(set(an.comp_of[i] for i in idxs)) > 1:
                new_same.append(c["cells"])
        elif k == "different_region":
            for ii in range(len(c["cells"])):
                for jj in range(ii + 1, len(c["cells"])):
                    a, b = idx_of(c["cells"][ii]), idx_of(c["cells"][jj])
                    if canon_pair(a, b) not in set(norm["different_region"]):
                        new_diff.append((cell_of(a), cell_of(b)))
        elif k == "candidate_elim":
            i = idx_of(c["cell"])
            for d in c["digits"]:
                if d not in norm["eliminated"].get(cell_of(i), []):
                    new_elim.append((cell_of(i), d))
            if i in an.candidates:
                new_cands.append((cell_of(i), "update"))
        elif k == "candidate_mark":
            i = idx_of(c["cell"])
            if set(c["digits"]) != an.candidates.get(i, set()):
                new_cands.append((cell_of(i), "mark"))
    advances = bool(new_values or new_same or new_diff or new_borders or new_elim or new_cands)
    out["advances"] = {
        "advances": advances,
        "new_values": new_values,
        "new_same_region": new_same,
        "new_different_region": new_diff,
        "new_borders": new_borders,
        "new_eliminations": new_elim,
        "candidate_ui_changes": new_cands,
    }
    if not advances:
        warnings.append("step does not add any new logical fact or candidate mark (redundant/reorganizing step)")

    # ---- final ok ----
    # ok: state locally valid, no syntax/logic/coverage violations, all claims entailed (candidate_mark: consistent)
    out["ok"] = bool(
        len(violations) == 0
        and out["ui_ops"]["ok"]
        and out["state"]["ok"]
        and len(claims) > 0
    )
    # R-4/R-5: ok is NOT sufficient for apply.  Applicability requires all of:
    #   ok && entailed && based_on.ok && advances
    # (apply additionally re-checks the current state's global consistency).
    out["applicable"] = bool(out["ok"] and out["entailed"] and bo_ok and advances)
    out["applicable_requires"] = "check ok && entailed && based_on.ok && advances; apply additionally requires full-model state consistency (sat)"
    out["time_s"] = round(time.time() - t_start, 2)

    # ---- oracle (explicit, separate; never influences statuses) ----
    if oracle:
        out["oracle"] = oracle_sanity(claims, claim_out)
    return out


def oracle_sanity(claims, claim_out):
    """Explicit oracle sanity block.  Reads .browser/puzzle.json and the
    analysis partition.  Output here never changes any status."""
    res = {"enabled": True, "source": ".browser/puzzle.json + " + ORACLE_PARTITION_SOURCE,
           "claims": [], "warnings": []}
    try:
        puz = json.load(open(PUZZLE_JSON, "r", encoding="utf-8"))
        sol = puz["solution"]
        grid = [[int(sol[r * 9 + c]) for c in range(9)] for r in range(9)]
        reg = [[ord(ch) - ord("A") for ch in row] for row in ORACLE_PARTITION_ROWS]
    except Exception as e:
        res["error"] = "oracle data unavailable: %s" % e
        return res
    for c in claims:
        k = c.get("kind")
        truth = None
        detail = ""
        if k == "digit":
            i = idx_of(c["cell"]); r, cc = rc_of(i)
            truth = grid[r][cc] == c["value"]
            detail = "oracle grid has %s=%d" % (c["cell"], grid[r][cc])
        elif k == "border":
            a, b = idx_of(c["cells"][0]), idx_of(c["cells"][1])
            ra, ca = rc_of(a); rb, cb = rc_of(b)
            truth = reg[ra][ca] != reg[rb][cb]
            detail = "oracle regions: %s vs %s" % ("ABCDEFGHI"[reg[ra][ca]], "ABCDEFGHI"[reg[rb][cb]])
        elif k == "same_region":
            idxs = [idx_of(x) for x in c["cells"]]
            labs = {reg[rc_of(i)[0]][rc_of(i)[1]] for i in idxs}
            truth = len(labs) == 1
            detail = "oracle region labels %s" % sorted("ABCDEFGHI"[x] for x in labs)
        elif k == "different_region":
            idxs = [idx_of(x) for x in c["cells"]]
            labs = [reg[rc_of(i)[0]][rc_of(i)[1]] for i in idxs]
            truth = len(set(labs)) == len(labs)
            detail = "oracle region labels %s" % "".join("ABCDEFGHI"[x] for x in labs)
        elif k == "candidate_elim":
            i = idx_of(c["cell"]); r, cc = rc_of(i)
            truth = grid[r][cc] not in c["digits"]
            detail = "oracle grid has %s=%d" % (c["cell"], grid[r][cc])
        elif k == "candidate_mark":
            i = idx_of(c["cell"]); r, cc = rc_of(i)
            truth = set(c["digits"]) <= {grid[r][cc]}
            detail = "oracle grid value at %s is %d; marked digits %s" % (c["cell"], grid[r][cc], c["digits"])
        ent = {"index": c["index"], "kind": k, "oracle_truth": truth, "detail": detail}
        if truth is not None and c["index"] < len(claim_out):
            st = claim_out[c["index"]]["status"]
            if st == "entailed":
                ent["solver_status_consistent_with_oracle"] = bool(truth)
            elif st == "contradiction":
                ent["solver_status_consistent_with_oracle"] = not bool(truth)
            elif st in ("consistent", "unproven"):
                ent["solver_status_consistent_with_oracle"] = None
            if ent.get("solver_status_consistent_with_oracle") is False:
                res["warnings"].append("oracle mismatch on claim[%d] (%s): oracle=%s but solver status=%s" % (c["index"], k, truth, st))
        res["claims"].append(ent)
    return res


# ---------------------------------------------------------------------------
# init / validate-state / apply
# ---------------------------------------------------------------------------
def cmd_init(args):
    path = args.state
    if os.path.exists(path) and not args.force:
        try:
            cur = json.load(open(path, "r", encoding="utf-8"))
            if cur.get("accepted_steps"):
                return {"ok": False, "error": "state already has accepted steps; use --force to overwrite", "path": path}
        except Exception:
            pass
    st = default_state()
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(st, f, ensure_ascii=False, indent=2)
        f.write("\n")
    return {"ok": True, "path": path, "state": st}


def cmd_validate(args):
    path = args.state
    if not os.path.exists(path):
        return {"ok": False, "error": "state file not found: %s" % path, "path": path}
    try:
        raw = json.load(open(path, "r", encoding="utf-8"))
    except Exception as e:
        return {"ok": False, "error": "cannot parse state: %s" % e, "path": path}
    norm, errors, warnings = normalize_state(raw)
    if norm is None:
        return {"ok": False, "path": path, "errors": errors, "warnings": warnings}
    an, res = analyze_state(norm, deep=args.deep, timeout_s=args.timeout)
    out = dict(res)
    out["path"] = path
    out["state"] = {"version": norm["version"], "accepted_steps": len(norm["accepted_steps"]), "values": norm["values"]}
    # surface normalized warnings not already in res
    for w in warnings:
        if w not in out["warnings"]:
            out["warnings"].append(w)
    out["ok"] = res["ok"] and not errors
    if errors:
        out["errors"] = errors + out["errors"]
    return out


def apply_step_to_state(raw_state, step, claims):
    """Apply claims + UI ops from a checked/accepted step.  Returns (new_state, info)."""
    norm, errors, warnings = normalize_state(raw_state)
    if norm is None or errors:
        raise ValueError("invalid current state: %s" % "; ".join(errors))
    info = {"errors": [], "warnings": []}
    st = {
        "version": norm["version"],
        "puzzle": norm["puzzle"],
        "values": list(norm["values"]),
        "candidates": {k: list(v) for k, v in norm["candidates"].items()},
        "eliminated": {k: list(v) for k, v in norm["eliminated"].items()},
        "same_region": [[cell_of(p[0]), cell_of(p[1])] for p in norm["same_region"]],
        "different_region": [[cell_of(p[0]), cell_of(p[1])] for p in norm["different_region"]],
        "borders": [[cell_of(p[0]), cell_of(p[1])] for p in norm["borders"]],
        "regions": {k: [cell_of(i) for i in v] for k, v in norm["regions"].items()},
        "accepted_steps": list(norm["accepted_steps"]),
    }
    same_set = {canon_pair(idx_of(a), idx_of(b)) for a, b in st["same_region"]}
    diff_set = {canon_pair(idx_of(a), idx_of(b)) for a, b in st["different_region"]}
    border_set = {canon_pair(idx_of(a), idx_of(b)) for a, b in st["borders"]}

    def add_same(a, b):
        pair = canon_pair(idx_of(a), idx_of(b))
        if pair not in same_set:
            same_set.add(pair)
            st["same_region"].append([cell_of(pair[0]), cell_of(pair[1])])

    def add_diff(a, b, border=False):
        pair = canon_pair(idx_of(a), idx_of(b))
        if pair not in diff_set:
            diff_set.add(pair)
            st["different_region"].append([cell_of(pair[0]), cell_of(pair[1])])
        if border and pair not in border_set:
            border_set.add(pair)
            st["borders"].append([cell_of(pair[0]), cell_of(pair[1])])

    parsed_ops, op_records, ui_err, ui_warn = parse_ui_ops(step.get("ui_ops", []))
    info["warnings"].extend(ui_warn)

    for c in claims:
        kind = c["kind"]
        if kind == "digit":
            i = idx_of(c["cell"])
            st["values"][i] = str(c["value"])
            st["candidates"].pop(cell_of(i), None)
            # a filled cell no longer needs elimination markers
            st["eliminated"].pop(cell_of(i), None)
        elif kind == "border":
            a, b = idx_of(c["cells"][0]), idx_of(c["cells"][1])
            add_diff(c["cells"][0], c["cells"][1], border=True)
        elif kind == "same_region":
            cells = c["cells"]
            # chain consecutive claimed cells; DSU closure gives all pairs
            for x, y in zip(cells, cells[1:]):
                add_same(x, y)
        elif kind == "different_region":
            cells = c["cells"]
            for ii in range(len(cells)):
                for jj in range(ii + 1, len(cells)):
                    a, b = idx_of(cells[ii]), idx_of(cells[jj])
                    add_diff(cells[ii], cells[jj], border=are_adjacent(a, b))
        elif kind == "candidate_elim":
            cell = c["cell"]
            cur = set(st["eliminated"].get(cell, []))
            cur |= set(c["digits"])
            st["eliminated"][cell] = sorted(cur)
            if cell in st["candidates"]:
                rem = sorted(set(st["candidates"][cell]) - set(c["digits"]))
                if rem:
                    st["candidates"][cell] = rem
                else:
                    st["candidates"].pop(cell, None)
        elif kind == "candidate_mark":
            cell = c["cell"]
            if c["digits"]:
                st["candidates"][cell] = sorted(set(c["digits"]))
            else:
                st["candidates"].pop(cell, None)
        else:
            info["errors"].append("unsupported claim kind in apply: %r" % kind)

    # K ops: if a color group has exactly 9 connected cells, and all are in one
    # merged-same component (validated), record it as a complete region.
    # Build DSU from new state same_region + regions to check.
    dsu = UnionFind()
    for a, b in st["same_region"]:
        dsu.union(idx_of(a), idx_of(b))
    for label, cells in st["regions"].items():
        idxs = [idx_of(x) for x in cells]
        for x in idxs[1:]:
            dsu.union(idxs[0], x)
    for color, cells in parsed_ops["K"].items():
        if color == "none":
            continue
        idxs = list(cells)
        if len(idxs) == 9 and is_connected(idxs) and len({dsu.find(i) for i in idxs}) == 1:
            if color in st["regions"] and set(idx_of(x) for x in st["regions"][color]) != set(idxs):
                info["warnings"].append("K color %r already recorded as a different region; not overwriting" % color)
            else:
                st["regions"].setdefault(color, sorted(cell_of(i) for i in idxs))

    # sort lists deterministically
    st["same_region"] = sorted((sorted(p) for p in st["same_region"]), key=lambda p: (idx_of(p[0]), idx_of(p[1])))
    st["different_region"] = sorted((sorted(p) for p in st["different_region"]), key=lambda p: (idx_of(p[0]), idx_of(p[1])))
    st["borders"] = sorted((sorted(p) for p in st["borders"]), key=lambda p: (idx_of(p[0]), idx_of(p[1])))
    st["eliminated"] = {k: sorted(v) for k, v in sorted(st["eliminated"].items(), key=lambda kv: idx_of(kv[0]))}
    st["candidates"] = {k: sorted(v) for k, v in sorted(st["candidates"].items(), key=lambda kv: idx_of(kv[0]))}
    st["regions"] = {k: sorted(v, key=lambda x: idx_of(x)) for k, v in st["regions"].items()}
    st["values"] = "".join(st["values"])

    step_no = step.get("step")
    if isinstance(step_no, int) and step_no not in st["accepted_steps"]:
        st["accepted_steps"].append(step_no)
    st["version"] = norm["version"] + 1
    return st, info


def cmd_apply(args):
    step_path = args.step
    if not os.path.exists(step_path):
        return {"ok": False, "error": "step file not found: %s" % step_path}
    try:
        step = json.load(open(step_path, "r", encoding="utf-8"))
    except Exception as e:
        return {"ok": False, "error": "cannot parse step: %s" % e}
    if not os.path.exists(args.state):
        return {"ok": False, "error": "state file not found: %s" % args.state}
    try:
        raw_state = json.load(open(args.state, "r", encoding="utf-8"))
    except Exception as e:
        return {"ok": False, "error": "cannot parse state: %s" % e}
    norm, errors, warnings = normalize_state(raw_state)
    if norm is None or errors:
        return {"ok": False, "error": "invalid current state", "errors": errors}

    # ---- audit gate ----
    audit_info = None
    audit_path = args.audit
    if audit_path is None:
        auto = os.path.join(ROOT, "solver", "audits", "step-%03d.json" % step.get("step", 0))
        if os.path.exists(auto):
            audit_path = auto
    if audit_path is not None:
        if not os.path.exists(audit_path):
            return {"ok": False, "error": "audit file not found: %s" % audit_path}
        try:
            audit = json.load(open(audit_path, "r", encoding="utf-8"))
        except Exception as e:
            return {"ok": False, "error": "cannot parse audit: %s" % e}
        audit_info = {"path": audit_path, "verdict": audit.get("verdict")}
        if audit.get("verdict") != "accept":
            return {"ok": False, "error": "audit verdict is %r, not 'accept'; refusing to apply" % (audit.get("verdict"),), "audit": audit_info}
    elif not args.force:
        return {"ok": False, "error": "no audit file found and --force not given; apply requires an accept audit (pass --audit PATH or --force)"}

    # ---- R-3: global consistency of the CURRENT state before any write ----
    # Local validation can pass on a state that is globally UNSAT (e.g.
    # r7c1=1,r7c2=2).  If we skip this, every claim would be vacuously
    # "entailed" and apply could write a bogus state.  Always run the full
    # rule model on the current state; unsat/unknown => refuse.
    base_cons = deep_state_check(norm, timeout_s=args.timeout)
    if base_cons.get("status") != "sat":
        return {"ok": False,
                "error": "current state is not globally consistent (full model status=%r); refusing to apply" % (base_cons.get("status"),),
                "base_state_consistency": base_cons,
                "audit": audit_info}

    # ---- run check (default mode, no oracle) ----
    chk = check_step(step_path, state_path=args.state, deep=args.deep, oracle=False,
                     timeout_s=args.timeout, no_z3=False)
    if not chk.get("ok") or not chk.get("entailed"):
        return {"ok": False, "error": "step check failed; not applying", "check": chk,
                "base_state_consistency": base_cons}

    # ---- based_on must match current state ----
    bo = step.get("based_on", {})
    bo_ok = isinstance(bo, dict) and \
        (bo.get("state_version") in (None, norm["version"])) and \
        (bo.get("accepted_steps") in (None, len(norm["accepted_steps"])))
    if not bo_ok and not args.force:
        return {"ok": False, "error": "based_on does not match current state; refusing to apply (use --force to override)", "based_on": chk.get("based_on")}
    # ---- R-4: require a strictly advancing step ----
    if not chk.get("advances", {}).get("advances", False) and not args.force:
        return {"ok": False, "error": "step does not advance state/logical facts; refusing to apply (use --force to override)", "advances": chk.get("advances"), "based_on": chk.get("based_on")}

    # ---- apply ----
    claims_for_apply = []
    for c in chk["claims"]:
        if c["kind"] == "digit":
            claims_for_apply.append({"kind": "digit", "cell": c["cell"], "value": c["value"]})
        elif c["kind"] == "border":
            claims_for_apply.append({"kind": "border", "cells": c["cells"]})
        elif c["kind"] == "same_region":
            claims_for_apply.append({"kind": "same_region", "cells": c["cells"]})
        elif c["kind"] == "different_region":
            claims_for_apply.append({"kind": "different_region", "cells": c["cells"]})
        elif c["kind"] == "candidate_elim":
            claims_for_apply.append({"kind": "candidate_elim", "cell": c["cell"], "digits": c["digits"]})
        elif c["kind"] == "candidate_mark":
            claims_for_apply.append({"kind": "candidate_mark", "cell": c["cell"], "digits": c["digits"]})
    try:
        new_state, info = apply_step_to_state(raw_state, step, claims_for_apply)
    except Exception as e:
        return {"ok": False, "error": "apply failed: %s" % e}
    # validate new state locally
    nnorm, nerr, nwarn = normalize_state(new_state)
    if nnorm is None or nerr:
        return {"ok": False, "error": "resulting state is structurally invalid", "errors": nerr, "new_state": new_state}
    an2, sres2 = analyze_state(nnorm, deep=False, timeout_s=args.timeout)
    if not sres2["ok"]:
        return {"ok": False, "error": "resulting state fails local validation; not writing", "errors": an2.errors, "new_state": new_state}
    if args.dry_run:
        return {"ok": True, "dry_run": True, "applied_step": step.get("step"), "new_version": new_state["version"],
                "state": new_state, "audit": audit_info,
                "base_state_consistency": base_cons,
                "check": {"ok": chk["ok"], "entailed": chk["entailed"], "applicable": chk.get("applicable")},
                "warnings": info.get("warnings", [])}
    # atomic write
    os.makedirs(os.path.dirname(os.path.abspath(args.state)), exist_ok=True)
    tmp = args.state + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(new_state, f, ensure_ascii=False, indent=2)
        f.write("\n")
    os.replace(tmp, args.state)
    return {"ok": True, "applied_step": step.get("step"), "new_version": new_state["version"],
            "state_path": args.state, "audit": audit_info,
            "base_state_consistency": base_cons,
            "check": {"ok": chk["ok"], "entailed": chk["entailed"], "applicable": chk.get("applicable")},
            "new_state": new_state, "warnings": info.get("warnings", [])}


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------
def build_parser():
    p = argparse.ArgumentParser(description="MaEw rule engine (Latin square + 9 hidden regions + 40 outer clues)")
    sub = p.add_subparsers(dest="cmd", required=True)

    pi = sub.add_parser("init", help="write the initial empty state")
    pi.add_argument("--state", default=DEFAULT_STATE)
    pi.add_argument("--force", action="store_true")

    pv = sub.add_parser("validate-state", help="validate solver/state.json")
    pv.add_argument("--state", default=DEFAULT_STATE)
    pv.add_argument("--deep", action="store_true", help="also check satisfiability with the full Z3 rule model")
    pv.add_argument("--timeout", type=float, default=60.0)

    pc = sub.add_parser("check", help="check one deduction step against the state and the rules")
    pc.add_argument("step")
    pc.add_argument("--state", default=DEFAULT_STATE)
    pc.add_argument("--deep", action="store_true", help="also cross-check all claims with Z3")
    pc.add_argument("--oracle", action="store_true", help="EXPLICIT oracle sanity block; never affects statuses")
    pc.add_argument("--no-z3", action="store_true", help="disable Z3 fallback (unresolved claims become unproven)")
    pc.add_argument("--timeout", type=float, default=60.0)
    pc.add_argument("--wait", type=float, default=0.0, help="poll up to SECONDS for the step file")

    pa = sub.add_parser("apply", help="apply an audited/accepted step to the state")
    pa.add_argument("step")
    pa.add_argument("--state", default=DEFAULT_STATE)
    pa.add_argument("--audit", default=None, help="audit JSON path (default: auto-detect solver/audits/step-NNN.json)")
    pa.add_argument("--deep", action="store_true")
    pa.add_argument("--timeout", type=float, default=60.0)
    pa.add_argument("--dry-run", action="store_true", help="compute the new state but do not write it")
    pa.add_argument("--force", action="store_true", help="override audit/based_on gates (use with care)")

    return p


def main(argv=None):
    parser = build_parser()
    args = parser.parse_args(argv)
    if args.cmd == "init":
        out = cmd_init(args)
    elif args.cmd == "validate-state":
        out = cmd_validate(args)
    elif args.cmd == "check":
        out = check_step(args.step, state_path=args.state, deep=args.deep, oracle=args.oracle,
                         timeout_s=args.timeout, no_z3=args.no_z3, wait_s=args.wait)
    elif args.cmd == "apply":
        out = cmd_apply(args)
    else:
        out = {"ok": False, "error": "unknown command"}
    print(json.dumps(out, ensure_ascii=False, indent=2))
    return 0 if out.get("ok") else 1


if __name__ == "__main__":
    sys.exit(main())
