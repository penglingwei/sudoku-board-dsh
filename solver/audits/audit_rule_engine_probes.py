#!/usr/bin/env python3
"""logic-auditor: black-box probes of solver/rule_engine.py.

Runs the real CLI on synthetic steps/states written under solver/audits/ and
records whether the engine's verdicts are logically correct:

  * true-but-not-locally-forced claims must come out `entailed` via Z3;
  * false claims must come out `contradiction` (never `entailed`);
  * candidate_mark is UI-only (`consistent`, never `entailed` as logic);
  * malformed / unsupported / uncovered ui_ops must fail `ok`;
  * state validation must reject locally inconsistent states and (with --deep)
    a locally-ok but globally-UNSAT state;
  * apply must honour the audit verdict + based_on gate;
  * default mode must not need .browser/puzzle.json; --oracle must not change
    any status.

Expected values below are written by the auditor from independent reasoning
(see solver/audits/audit_full.py for the independent full-model checks), NOT
copied from engine output.
"""
import json
import os
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ENGINE = os.path.join(ROOT, "solver", "rule_engine.py")
AUD = os.path.join(ROOT, "solver", "audits")
PROBES = os.path.join(AUD, "probes")
STATES = os.path.join(AUD, "probe_states")
os.makedirs(PROBES, exist_ok=True)
os.makedirs(STATES, exist_ok=True)

V1 = os.path.join(STATES, "state_v1.json")
V2 = os.path.join(ROOT, "solver", "state.json")

def run_engine(args, timeout=240, engine=ENGINE, cwd=ROOT):
    t0 = __import__("time").time()
    try:
        p = subprocess.run([sys.executable, engine] + args, cwd=cwd,
                           capture_output=True, text=True, timeout=timeout)
        out = p.stdout
        try:
            d = json.loads(out)
        except Exception:
            d = {"_parse_error": out[:500], "_stderr": p.stderr[:500]}
        d["_exit"] = p.returncode
        d["_wall_s"] = round(__import__("time").time() - t0, 2)
        return d
    except subprocess.TimeoutExpired:
        return {"_timeout": timeout}

def write_step(name, claims, ui_ops, step_no):
    p = os.path.join(PROBES, name + ".json")
    json.dump({"step": step_no, "title": name, "based_on": {"state_version": 1, "accepted_steps": 0},
               "claims": claims, "reasoning": "auditor probe (not a real step)", "ui_ops": ui_ops},
              open(p, "w"), ensure_ascii=False, indent=1)
    return p

def summarize(d):
    if d is None or "_timeout" in d:
        return {"timeout": True}
    out = {"exit": d.get("_exit"), "wall_s": d.get("_wall_s"),
           "ok": d.get("ok"), "entailed": d.get("entailed")}
    if "violations" in d:
        out["violations"] = d.get("violations")
        out["warnings"] = d.get("warnings")
    if "claims" in d and isinstance(d["claims"], list):
        out["claims"] = [{k: c.get(k) for k in ("index", "kind", "status", "reason", "proof_method")
                          if c.get(k) is not None} for c in d["claims"]]
    if "ui_ops" in d and isinstance(d["ui_ops"], dict):
        out["ui_ops_ok"] = d["ui_ops"].get("ok")
        out["ui_ops_errors"] = d["ui_ops"].get("errors")
    if "advances" in d and isinstance(d["advances"], dict):
        out["advances"] = d["advances"].get("advances")
    if "based_on" in d and isinstance(d["based_on"], dict):
        out["based_on"] = d["based_on"]
    if "state" in d and isinstance(d["state"], dict):
        out["state_ok"] = d["state"].get("ok")
        out["state_consistency"] = d["state"].get("consistency")
    return out

results = []
def rec(name, expected, d, extra=None):
    s = summarize(d)
    if extra:
        s.update(extra)
    entry = {"probe": name, "expected": expected, "result": s}
    results.append(entry)
    print("==", name, "==")
    print("   expected:", expected)
    print("   result:", json.dumps(s, ensure_ascii=False)[:600])
    return s

# ---------------- quick probes (no deep Z3 / local or fast) ----------------
def quick():
    # Q1 false digit forced by clue -> contradiction, local
    p = write_step("p_q1_false_digit_r7c1_2", [{"kind": "digit", "cell": "r7c1", "value": 2}],
                   [{"cmd": "F", "script": "r7c1=2"}], 901)
    d = run_engine(["check", p, "--state", V1]); s = rec("Q1 false digit r7c1=2 (clue forces 1)", "contradiction; ok=false", d)
    assert s["claims"][0]["status"] == "contradiction" and s["ok"] is False

    # Q2 malformed: missing ui coverage
    p = write_step("p_q2_missing_ui", [{"kind": "digit", "cell": "r7c1", "value": 1}], [], 902)
    d = run_engine(["check", p, "--state", V1]); s = rec("Q2 digit claim without ui_ops", "claims entailed but ui coverage error; ok=false", d)
    assert s["claims"][0]["status"] == "entailed" and s["ui_ops_ok"] is False and s["ok"] is False

    # Q3 F conflicts with claim
    p = write_step("p_q3_f_conflict", [{"kind": "digit", "cell": "r7c1", "value": 1}],
                   [{"cmd": "F", "script": "r7c1=2"}], 903)
    d = run_engine(["check", p, "--state", V1]); s = rec("Q3 F r7c1=2 vs claim r7c1=1", "ui_ops error; ok=false", d)
    assert s["ui_ops_ok"] is False and s["ok"] is False

    # Q4 unsupported B op
    p = write_step("p_q4_unsupported_B", [{"kind": "border", "cells": ["r7c1", "r7c2"]}],
                   [{"cmd": "B", "script": "r7c1|r7c2 r5c1|r5c2"}], 904)
    d = run_engine(["check", p, "--state", V1]); s = rec("Q4 extra B op not supported", "ui_ops error; ok=false", d)
    assert s["ui_ops_ok"] is False and s["ok"] is False

    # Q5 non-adjacent border claim
    p = write_step("p_q5_border_nonadj", [{"kind": "border", "cells": ["r7c1", "r7c3"]}],
                   [{"cmd": "B", "script": "r7c1|r7c3"}], 905)
    d = run_engine(["check", p, "--state", V1]); s = rec("Q5 border r7c1|r7c3 non-adjacent", "claim contradiction; ui parse error; ok=false", d)
    assert s["claims"][0]["status"] == "contradiction" and s["ui_ops_ok"] is False and s["ok"] is False

    # Q6 K color with a known different pair
    p = write_step("p_q6_K_diff_pair", [{"kind": "border", "cells": ["r7c1", "r7c2"]}],
                   [{"cmd": "B", "script": "r7c1|r7c2"}, {"cmd": "K", "script": "X=r7c1,r7c2"}], 906)
    d = run_engine(["check", p, "--state", V1]); s = rec("Q6 K colors a known-different pair", "ui_ops error; ok=false", d)
    assert s["ui_ops_ok"] is False and s["ok"] is False

    # Q7 candidate_mark includes an impossible digit (1 impossible at r7c2 because r7c1=1)
    p = write_step("p_q7_mark_impossible", [{"kind": "candidate_mark", "cell": "r7c2", "digits": [1, 2]}],
                   [{"cmd": "C", "script": "r7c2=12"}], 907)
    d = run_engine(["check", p, "--state", V1]); s = rec("Q7 candidate_mark r7c2=12 (1 impossible)", "contradiction; ok=false", d)
    assert s["claims"][0]["status"] == "contradiction" and s["ok"] is False

    # Q8 candidate_mark-only step (all locally possible): logical entailed flag?
    marks = [2, 3, 4, 5, 6, 7, 8, 9]
    p = write_step("p_q8_mark_only", [{"kind": "candidate_mark", "cell": "r7c2", "digits": marks}],
                   [{"cmd": "C", "script": "r7c2=23456789"}], 908)
    d = run_engine(["check", p, "--state", V1]); s = rec("Q8 candidate_mark-only step r7c2=2..9", "mark consistent; OBSERVE entailed/ok", d)

    # Q9 candidate_elim locally entailed
    p = write_step("p_q9_elim_local", [{"kind": "candidate_elim", "cell": "r7c1", "digits": [2, 3, 4]}],
                   [{"cmd": "C", "script": "r7c1=1"}], 909)
    d = run_engine(["check", p, "--state", V1]); s = rec("Q9 candidate_elim r7c1 2,3,4", "entailed (cell fixed 1)", d)
    assert s["claims"][0]["status"] == "entailed" and s["ok"] is True

    # Q10 unknown claim kind
    p = write_step("p_q10_unknown_kind", [{"kind": "foo", "cell": "r1c1"}], [], 910)
    d = run_engine(["check", p, "--state", V1]); s = rec("Q10 unknown claim kind", "violation; ok=false", d)
    assert s["ok"] is False

    # Q11 empty claims
    p = write_step("p_q11_empty", [], [], 911)
    d = run_engine(["check", p, "--state", V1]); s = rec("Q11 empty claims", "violation; ok=false", d)
    assert s["ok"] is False

    # Q12 stale step against current v2 state
    d = run_engine(["check", os.path.join(ROOT, "solver", "steps", "step-001.json"), "--state", V2])
    s = rec("Q12 step-001 checked against current state v2", "based_on mismatch; advances=false; OBSERVE ok", d)
    assert s["based_on"] is not None and s["based_on"].get("ok") is False

    # Q13 default mode without .browser/puzzle.json (isolated copy)
    iso = os.path.join(AUD, "oracle_isolation")
    os.makedirs(iso, exist_ok=True)
    shutil.copy(ENGINE, os.path.join(iso, "rule_engine_iso.py"))
    d = run_engine(["check", os.path.join(ROOT, "solver", "steps", "step-001.json"), "--state", V1],
                   engine=os.path.join(iso, "rule_engine_iso.py"))
    s = rec("Q13 default-mode check with engine copied where puzzle.json is absent", "same verdicts as normal default mode", d)
    assert s["ok"] is True and s["entailed"] is True and s["claims"][0]["status"] == "entailed"
    d2 = run_engine(["check", os.path.join(ROOT, "solver", "steps", "step-001.json"), "--state", V1, "--oracle"],
                    engine=os.path.join(iso, "rule_engine_iso.py"))
    s2 = rec("Q14 --oracle with puzzle.json absent", "oracle block reports error; default verdicts unchanged", d2)
    assert s2["ok"] is True and s2["entailed"] is True
    # Q15 normal --oracle must not change statuses vs no oracle
    d0 = run_engine(["check", os.path.join(ROOT, "solver", "steps", "step-001.json"), "--state", V1])
    d1 = run_engine(["check", os.path.join(ROOT, "solver", "steps", "step-001.json"), "--state", V1, "--oracle"])
    key = lambda dd: (dd.get("ok"), dd.get("entailed"), [(c["kind"], c["status"]) for c in dd.get("claims", [])])
    rec("Q15 oracle does not change verdicts", "same (ok,entailed,claim statuses) with/without --oracle",
        d0, extra={"with_oracle": key(d1), "without_oracle": key(d0), "oracle_present": "oracle" in d1, "oracle_absent_without": "oracle" not in d0})
    assert key(d0) == key(d1) and "oracle" in d1 and "oracle" not in d0

    # Q16 apply gate: fake reject audit
    fake_audit = os.path.join(AUD, "probe_states", "fake_reject_audit.json")
    json.dump({"step": 1, "verdict": "reject", "checks": [], "advances": False, "progress": "", "issues": ["x"], "suggested_fix": ""}, open(fake_audit, "w"))
    d = run_engine(["apply", os.path.join(ROOT, "solver", "steps", "step-001.json"), "--state", V1, "--audit", fake_audit, "--dry-run"])
    rec("Q16 apply with reject audit", "refuses (ok=false)", d, extra={"ok": d.get("ok"), "error": d.get("error")})
    assert d.get("ok") is False and "reject" in str(d.get("error"))

    # Q17 apply step-001 on v1 with real accept audit, dry-run
    d = run_engine(["apply", os.path.join(ROOT, "solver", "steps", "step-001.json"), "--state", V1, "--dry-run"])
    s = rec("Q17 apply step-001 on v1 (dry-run, audit=accept)", "ok, new_version=2, state matches solver/state.json", d)
    match = d.get("state") == json.load(open(V2))
    rec("Q17b applied state equals current solver/state.json", "identical JSON", d, extra={"identical": match})
    assert d.get("ok") is True and match

    # Q18 apply step-001 on already-applied v2 -> based_on mismatch -> refuse
    d = run_engine(["apply", os.path.join(ROOT, "solver", "steps", "step-001.json"), "--state", V2, "--dry-run"])
    rec("Q18 apply step-001 on current v2 (stale based_on)", "refuses (ok=false)", d, extra={"ok": d.get("ok"), "error": d.get("error")})
    assert d.get("ok") is False

# ---------------- state validation probes ----------------
def state_probes():
    base = json.load(open(V1))
    def clone(**kw):
        s = json.loads(json.dumps(base))
        s.update(kw)
        return s
    def write_state(name, st):
        p = os.path.join(STATES, name + ".json")
        json.dump(st, open(p, "w"), ensure_ascii=False, indent=1)
        return p

    cases = []
    # V1 wrong value
    cases.append(("V1 values r7c1=2 (clue 1 forces 1)", write_state("v1_r7c1_2", clone(values="0"*54 + "2" + "0"*26)), False))
    # V2 same_region r7c1,r7c2 conflicts with clue-forced border
    cases.append(("V2 same_region r7c1,r7c2 vs clue", write_state("v2_same_r7c1_r7c2", clone(same_region=[["r7c1", "r7c2"]])), False))
    # V3 duplicate digit in row
    v = "0"*54 + "1" + "0"*8 + "1" + "0"*17  # r7c1=1, r8c1=1
    cases.append(("V3 column duplicate 1 (r7c1,r8c1)", write_state("v3_col_dup", clone(values=v)), False))
    # V4 r7c1=1 without explicit border: locally valid, border derived
    v = "0"*54 + "1" + "0"*26
    cases.append(("V4 r7c1=1, no border recorded (border is derived)", write_state("v4_r7c1_1_noborder", clone(values=v)), True))
    # V5 candidate 1 at r7c2 (1 impossible because r7c1=1)
    cases.append(("V5 candidates r7c2=1 with r7c1=1", write_state("v5_cand_1", clone(values=v, candidates={"r7c2": [1, 2]})), False))
    # V6 eliminated digit at fixed cell
    cases.append(("V6 eliminated r7c1=[1] while r7c1=1", write_state("v6_elim_fixed", clone(values=v, eliminated={"r7c1": [1]})), False))
    # V7 different_region without border (warning only expected)
    cases.append(("V7 different_region r7c1,r7c2 without borders entry", write_state("v7_diff_no_border", clone(values=v, different_region=[["r7c1", "r7c2"]])), True))
    # V8 regions with 8 cells
    cases.append(("V8 region A with 8 cells", write_state("v8_region8", clone(regions={"A": ["r1c1","r1c2","r1c3","r1c4","r1c5","r1c6","r1c7","r1c8"]})), False))
    # V9 disconnected 9-cell region
    cells9 = ["r1c1","r1c2","r1c3","r1c4","r1c5","r1c6","r1c7","r1c8","r9c8"]
    cases.append(("V9 disconnected 9-cell region A", write_state("v9_region_disc", clone(regions={"A": cells9})), False))
    # V10 values r7c1=1,r7c2=2: locally OK, globally UNSAT (r7c2 must be 3)
    v = "0"*54 + "12" + "0"*25
    cases.append(("V10 values r7c1=1,r7c2=2 (locally ok, globally UNSAT)", write_state("v10_globally_unsat", clone(values=v)), True))

    for name, path, expect_ok in cases:
        d = run_engine(["validate-state", "--state", path])
        s = rec("STATE " + name, f"local ok={expect_ok}", d,
                extra={"errors": d.get("errors"), "warnings": d.get("warnings"),
                       "derived": {k: d.get("derived", {}).get(k) for k in ("forced_values", "forced_borders", "k1_known")} if isinstance(d.get("derived"), dict) else None})
        assert d.get("ok") is expect_ok, (name, d.get("ok"), expect_ok, d.get("errors"))

    # deep on V10: expect unsat detected
    d = run_engine(["validate-state", "--state", os.path.join(STATES, "v10_globally_unsat.json"), "--deep"], timeout=240)
    s = rec("STATE V10 --deep (globally UNSAT state)", "deep status unsat; ok=false", d,
            extra={"deep": d.get("deep"), "errors": d.get("errors")})
    assert d.get("ok") is False, "deep check failed to reject globally UNSAT state"

# ---------------- slow Z3 probes ----------------
def slow():
    def one(name, claims, ui_ops, step_no, expect_status, expect_ok, timeout=240):
        p = write_step(name, claims, ui_ops, step_no)
        d = run_engine(["check", p, "--state", V1, "--timeout", "150"], timeout=timeout)
        s = rec(name, f"claim status={expect_status}; ok={expect_ok}", d)
        if s.get("timeout"):
            print("   TIMEOUT")
            return d
        assert s["claims"][0]["status"] == expect_status, (name, s)
        assert s["ok"] is expect_ok, (name, s)
        return d

    # S1 true digit not locally forced: r7c2=3 (unique model)
    one("S1 r7c2=3 (true, Z3)", [{"kind": "digit", "cell": "r7c2", "value": 3}],
        [{"cmd": "F", "script": "r7c2=3"}], 921, "entailed", True)
    # S2 false digit: r7c2=2
    one("S2 r7c2=2 (false, Z3)", [{"kind": "digit", "cell": "r7c2", "value": 2}],
        [{"cmd": "F", "script": "r7c2=2"}], 922, "contradiction", False)
    # S3 false border: r6c1|r6c2 (both region D in the unique model)
    one("S3 border r6c1|r6c2 (false, Z3)", [{"kind": "border", "cells": ["r6c1", "r6c2"]}],
        [{"cmd": "B", "script": "r6c1|r6c2"}], 923, "contradiction", False)
    # S4 candidate_elim true via Z3: 2 impossible at r7c2
    one("S4 candidate_elim r7c2=[2] (true, Z3)", [{"kind": "candidate_elim", "cell": "r7c2", "digits": [2]}],
        [], 924, "entailed", True)
    # S5 same_region true via Z3: r1c1,r1c2 (both A)
    one("S5 same_region r1c1,r1c2 (true, Z3)", [{"kind": "same_region", "cells": ["r1c1", "r1c2"]}],
        [{"cmd": "K", "script": "A=r1c1,r1c2"}], 925, "entailed", True)
    # S6 different_region true via Z3: r1c1,r1c3 (A vs B)
    one("S6 different_region r1c1,r1c3 (true, Z3)", [{"kind": "different_region", "cells": ["r1c1", "r1c3"]}],
        [{"cmd": "K", "script": "a=r1c1 b=r1c3"}], 926, "entailed", True)

    # S7 alias-colour collision probe: in the lead's sudoku.mjs, 'A' resolves to
    # palette index 0 == 'blue'.  Two different proven-same groups painted with
    # K A=... and K blue=... therefore render in the SAME colour although the
    # labels are different strings.  Does rule_engine notice?
    d = one("S7 alias colours K A=... + K blue=... (same palette index 0)", [
            {"kind": "same_region", "cells": ["r1c1", "r1c2"]},
            {"kind": "same_region", "cells": ["r8c4", "r9c4"]},
        ], [{"cmd": "K", "script": "A=r1c1,r1c2"}, {"cmd": "K", "script": "blue=r8c4,r9c4"}],
        927, "entailed", True)
    rec("S7b note", "engine accepts distinct labels A and blue (same actual palette index 0 in lead script) -> possible misleading same-colour paint for two different proven-same groups",
        d, extra={"ui_ops_errors": d.get("ui_ops", {}).get("errors") if isinstance(d.get("ui_ops"), dict) else None,
                  "ks": d.get("ui_ops", {}).get("parsed", {}).get("K") if isinstance(d.get("ui_ops"), dict) else None})

if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "quick"
    if mode == "quick":
        quick()
        state_probes()
    elif mode == "slow":
        slow()
    out = os.path.join(AUD, "rule_engine_probe_results.json")
    try:
        prev = json.load(open(out))
    except Exception:
        prev = []
    prev = [r for r in prev if r["probe"] not in {x["probe"] for x in results}]
    prev.extend(results)
    json.dump(prev, open(out, "w"), ensure_ascii=False, indent=1)
    print("\nwrote", out)
