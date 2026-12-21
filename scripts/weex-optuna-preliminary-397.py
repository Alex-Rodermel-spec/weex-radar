"""One bounded read of public TRAIN aggregates; no write, order, or promotion."""
import json
import math
import sys
import urllib.request

import optuna

URL = "https://weex-radar.vercel.app/api/signals?mode=evolution-status"
IDS = ("BASE_30", "ATR_COST", "ATR_CHASE_ROOM_30", "ATR_DIRECT_120", "ATR_RETEST_60",
       "ATR_RETEST_120", "ATR_RETEST_240", "ATR_RETEST_DECAY_120", "ATR_RETEST_PROTECT_120")


def evaluate(data):
    s = data.get("entryExit370") or {}
    if s.get("policy") != "entry-exit-370-v1" or s.get("state") in ("INCOMPLETE", "STALE"):
        return {"state": "UNAVAILABLE"}
    result = {}
    optuna.logging.set_verbosity(optuna.logging.WARNING)
    for group in ("CRYPTO/LONG", "CRYPTO/SHORT", "METALS/LONG", "METALS/SHORT",
                  "FX/LONG", "FX/SHORT", "EQUITY/LONG", "EQUITY/SHORT"):
        g = s.get("cohorts", {}).get("TRAIN", {}).get(group, {})
        eligible = {}
        for arm in IDS:
            q = g.get(arm, {})
            fields = ("expected", "measured", "paired", "missing", "net", "stress", "pairedNet", "pairedStress")
            if not all(isinstance(q.get(k), (int, float)) and math.isfinite(q[k]) for k in fields):
                continue
            n = q["expected"]
            if n > 0 and 1 <= q["measured"] <= n and .8*n <= q["paired"] <= n and 0 <= q["missing"] <= .2*n:
                eligible[arm] = q
        if not eligible:
            result[group] = {"state": "INSUFFICIENT_SAMPLE", "trials": 0}
            continue
        def objective(trial):
            arm = trial.suggest_categorical("arm", sorted(eligible))
            return eligible[arm]["pairedStress"] / eligible[arm]["expected"]
        study = optuna.create_study(direction="maximize", sampler=optuna.samplers.GridSampler({"arm": sorted(eligible)}, seed=397))
        study.optimize(objective, n_trials=len(eligible), timeout=5, n_jobs=1)
        best = study.best_params["arm"]
        q = eligible[best]
        result[group] = {"state": "PARTIAL_TRAIN_SCREEN", "trials": len(study.trials), "best": best,
                         "measured": q["measured"], "expected": q["expected"], "pairedStressPerOpportunity": study.best_value,
                         "positive": q["measured"] >= 10 and all(q[k] > 0 for k in ("net", "stress", "pairedNet", "pairedStress"))}
    return {"state": "PARTIAL_TRAIN_ONLY", "sourceSlot": s.get("slot"), "optuna": optuna.__version__,
            "groups": result, "ordersSent": 0, "promotion": False, "independentValidation": False}

def recorded_entry_grid398(data):
    optuna.logging.set_verbosity(optuna.logging.WARNING)
    groups = {}
    joint = data.get("policy") in ("joint-replay-402-v1", "economics-replay-405-v1", "direction-replay-406-v1", "quality-replay-414-v1", "fixed-exit-replay-415-v1")
    scopes = dict(data.get("groups", {}))
    if joint:
        cells = data.get("byInstrumentDirection", {})
        if len(cells) != 60 or data.get("ordersSent") != 0 or data.get("automaticPromotion") is not False or data.get("fundingVerified") is not False:
            raise ValueError("JOINT_SCOPE_OR_FLAGS")
        scopes.update(cells)
    for direction, group in scopes.items():
        train, holdout = group["train"], group["holdout"]
        eligible = {k: v for k, v in train.items() if k != "BASE_30" and
                    (data.get("policy") != "fixed-exit-replay-415-v1" or k not in ("TP_SL_ONLY", "VOLUME_REVERSAL", "H30_FILL")) and
                    v["opportunities"] >= 20 and v["admitted"] >= max(10, .2*v["opportunities"]) and
                    (data.get("policy") not in ("direction-replay-406-v1", "fixed-exit-replay-415-v1") or (v["opportunities"] == train["BASE_30"]["opportunities"] and holdout[k]["opportunities"] == holdout["BASE_30"]["opportunities"]))}
        if not eligible:
            groups[direction] = {"state": "INSUFFICIENT_MATCHED_TRAIN", "trainMeasured": group["trainMeasured"],
                                 "holdoutMeasured": group["holdoutMeasured"]}
            continue
        def objective(trial):
            v = eligible[trial.suggest_categorical("arm", sorted(eligible))]
            return v["stress"] / v["opportunities"]
        study = optuna.create_study(direction="maximize",
            sampler=optuna.samplers.GridSampler({"arm": sorted(eligible)}, seed=398))
        study.optimize(objective, n_trials=len(eligible), timeout=5, n_jobs=1)
        arm = study.best_params["arm"]
        a, b = train[arm], holdout[arm]
        def passed(v):
            return v["admitted"] >= 10 and v["stress"] > 0 and v["net"] > 0 and v["stress"] > v["baselineStress"]
        passed_screen = passed(a) and passed(b) and group["trainMeasured"] >= .8*group["trainExpected"] and group["holdoutMeasured"] >= .8*group["holdoutExpected"]
        groups[direction] = {"state": "REQUIRES_PROSPECTIVE_PORTFOLIO" if passed_screen else "NOT_QUALIFIED",
                             "arm": arm, "trials": len(study.trials), "train": a, "holdout": b,
                             "trainExpected": group["trainExpected"],"holdoutExpected": group["holdoutExpected"]}
    ledger = {}
    for direction, group in data.get("ledgerChase", {}).items():
        eligible = {k:v for k,v in group["train"].items() if (data.get("policy") != "economics-replay-405-v1" or k != "BASE_30") and v["opportunities"] >= 20 and v["admitted"] >= max(10, .2*v["opportunities"])}
        if not eligible:
            ledger[direction] = {"state":"INSUFFICIENT_SAMPLE"}
            continue
        study = optuna.create_study(direction="maximize", sampler=optuna.samplers.GridSampler({"arm":sorted(eligible)}, seed=398))
        study.optimize(lambda t: eligible[t.suggest_categorical("arm",sorted(eligible))]["stress"]/eligible[t.params["arm"]]["opportunities"], n_trials=len(eligible), timeout=5, n_jobs=1)
        arm=study.best_params["arm"]
        ledger[direction]={"state":"CLOSED_FILL_SCREEN_ONLY","arm":arm,"trials":len(study.trials),"train":group["train"][arm],"holdout":group["holdout"][arm]}
    by_instrument = {}
    if joint:
        by_instrument = {k:groups.pop(k) for k in data["byInstrumentDirection"]}
        for k, item in by_instrument.items():
            src = data["byInstrumentDirection"][k]
            item.update(ledgerTrades=src["ledgerTrades"], eligible=src["eligible"],
                        trainExpected=src["trainExpected"], holdoutExpected=src["holdoutExpected"],
                        trainMeasured=src["trainMeasured"], holdoutMeasured=src["holdoutMeasured"])
        # Per-direction aggregate hypotheses are not transferable to symbols.
        return {"state":"HISTORICAL_SCREEN_ONLY","scope":"CLOSED_FILL_SELECTED_SAMPLE_ONLY",
                "optuna":optuna.__version__,"journal":data["journal"],"eligible":data["eligible"],
                "requests":data["requests"],"reasons":data["reasons"],"cut":data["cut"],
                "byDirection":groups,"byInstrumentDirection":by_instrument,
                **({"ledgerRrScreen": ledger} if data.get("policy") == "economics-replay-405-v1" else {}),
                "fundingVerified":False,"actualFillsVerified":False,"independentValidation":False,
                **({"receiptVerified":False} if data.get("policy") == "quality-replay-414-v1" else {}),
                "ordersSent":0,"promotion":False}
    return {"state":"HISTORICAL_SCREEN_ONLY","ledgerChase":ledger,"optuna":optuna.__version__,"journal":data["journal"],
            "eligible":data["eligible"],"requests":data["requests"],"reasons":data["reasons"],
            "cut":data["cut"],"groups":groups,"ordersSent":0,"promotion":False}



def rejected_structure_grid399(data):
    # Small, selected-on-refusal sample: hypothesis screen only, never
    # a market-profit or portfolio qualification. Use conservative 46bps +10.
    optuna.logging.set_verbosity(optuna.logging.WARNING)
    keys = ("BASE_30", "HOLD_BRACKET_120", "STRUCTURE_TP_120", "STRUCTURE_TPSL_120")
    groups = {}
    for direction in ("LONG", "SHORT"):
        rows = sorted([r for r in data["results"] if r.get("sample") == "REJECTED" and r.get("direction") == direction and r.get("mature") and r.get("hi") and r.get("lo") and all(r["hi"][k]["state"] in ("SKIP", "MEASURED") and r["lo"][k]["state"] in ("SKIP", "MEASURED") for k in keys)], key=lambda r:r["at"])
        def totals(records, cost):
            return {k: {"n": len(records), "admitted": sum(r[cost][k]["state"] == "MEASURED" for r in records), "netBps": sum(r[cost][k]["net"] for r in records), "stressBps": sum(r[cost][k]["stress"] for r in records)} for k in keys}
        whole = totals(rows, "hi")
        split = len(rows)*2//3
        train = totals(rows[:split], "hi")
        holdout = totals(rows[split:], "hi")
        eligible = [k for k in keys[2:] if split >= 8 and train[k]["admitted"] >= 3]
        out = {"state":"SAMPLE_ONLY", "n":len(rows), "cost26":totals(rows,"lo"), "cost46":whole, "train":train, "holdout":holdout}
        if eligible and len(rows)-split >= 4 and rows[split-1]["at"]+120*60000 <= rows[split]["at"]:
            study=optuna.create_study(direction="maximize", sampler=optuna.samplers.GridSampler({"arm":eligible}, seed=399))
            study.optimize(lambda t:train[t.suggest_categorical("arm",eligible)]["stressBps"]/split,n_trials=len(eligible),timeout=5,n_jobs=1)
            out.update({"state":"EXPLORATORY_ONLY","arm":study.best_params["arm"],"trials":len(study.trials)})
        else:
            out["state"]="INSUFFICIENT_NONOVERLAPPING_SAMPLE"
        groups[direction]=out
    recorded = {}
    for direction in ("LONG", "SHORT"):
        rows=sorted([r for r in data["results"] if r.get("sample")=="RECORDED" and r.get("direction")==direction and r.get("parity") and r.get("lo") and all(r["lo"][k]["state"] in ("SKIP","MEASURED") for k in keys)],key=lambda r:r["at"])
        def stats(records):
            return {k: {"n":len(records),"admitted":sum(r["lo"][k]["state"]=="MEASURED" for r in records),"netBps":sum(r["lo"][k]["net"] for r in records),"stressBps":sum(r["lo"][k]["stress"] for r in records)} for k in keys}
        split=len(rows)*2//3
        train,holdout=stats(rows[:split]),stats(rows[split:])
        eligible=[k for k in keys[2:] if split>=6 and train[k]["admitted"]>=2]
        out={"state":"INSUFFICIENT_NONOVERLAPPING_SAMPLE","n":len(rows),"all":stats(rows),"train":train,"holdout":holdout}
        if eligible and len(rows)-split>=3 and rows[split-1]["at"]+120*60000<=rows[split]["at"]:
            study=optuna.create_study(direction="maximize",sampler=optuna.samplers.GridSampler({"arm":eligible},seed=399))
            study.optimize(lambda t:train[t.suggest_categorical("arm",eligible)]["stressBps"]/split,n_trials=len(eligible),timeout=5,n_jobs=1)
            out.update({"state":"EXPLORATORY_RECORDED_FILLS_ONLY","arm":study.best_params["arm"],"trials":len(study.trials)})
        recorded[direction]=out
    return {"state":"RETROSPECTIVE_ONLY","groups":groups,"recorded":recorded,"optuna":optuna.__version__,"ordersSent":0,"promotion":False}

def timing_screen403(data):
    """Reuse recorded canonical timing aggregates; no fabricated per-symbol history."""
    optuna.logging.set_verbosity(optuna.logging.WARNING)
    timing = data.get("canonicalTiming") or {}
    if timing.get("policy") != "canonical-timing-v1":
        return {"state": "UNAVAILABLE"}
    ids = ("DELAY_0", "DELAY_5", "DELAY_10", "DELAY_15", "RETEST_5")
    def screen(arms, base, minimum=30):
        expected = arms.get(base, {}).get("expected", 0)
        eligible = {k: v for k, v in arms.items()
                    if expected >= minimum and v["expected"] == expected
                    and v["n"] >= max(10, .05 * expected)
                    and v["missing"] == 0 and v["n"] + v["skipped"] == expected
                    and all(math.isfinite(v[x]) for x in ("net", "stress"))}
        if base not in eligible or not eligible:
            return {"state": "INSUFFICIENT_COMPLETE_SAMPLE", "expected": expected}
        study = optuna.create_study(direction="maximize",
            sampler=optuna.samplers.GridSampler({"arm": sorted(eligible)}, seed=403))
        study.optimize(lambda t: eligible[t.suggest_categorical("arm", sorted(eligible))]["stress"] / expected,
                       n_trials=len(eligible), timeout=5, n_jobs=1)
        arm = study.best_params["arm"]
        q = eligible[arm]
        positive = q["n"] >= minimum and q["net"] > 0 and q["stress"] > 0 and q["stress"] > eligible[base]["stress"]
        return {"state": "REQUIRES_INDEPENDENT_VALIDATION" if positive else "NOT_QUALIFIED",
                "arm": arm, "trials": len(study.trials), "expected": expected, "measured": q["n"],
                "netBps": round(q["net"], 4), "stressBps": round(q["stress"], 4),
                "stressPerOpportunity": round(study.best_value, 4), "baselineStressBps": round(eligible[base]["stress"], 4)}
    historical = {}
    for cohort in timing.get("cohorts", []):
        key = cohort.get("key", "")
        if not key.startswith("TRAIN/"):
            continue
        arms = {a["arm"]: a for a in cohort.get("arms", []) if a.get("arm") in ids
                and all(isinstance(a.get(k), (int, float)) and math.isfinite(a[k])
                        for k in ("expected", "n", "skipped", "missing", "net", "stress"))}
        historical[key] = screen(arms, "DELAY_0")
    future = {}
    audit = timing.get("audit403") or {}
    if audit.get("policy") == "canonical-audit-403-v1" and audit.get("automaticPromotion") is False:
        for key, cell in audit.get("cells", {}).items():
            if not key.startswith("TRAIN/"):
                continue
            # Same cohort, same opportunity denominator, zero unknown rows.
            # Compare ablating FULL only; timing alternatives use the RR1 control.
            arms = {k: dict(zip(("expected", "n", "skipped", "missing", "net", "stress", "wins"), v))
                    for k, v in cell.items() if isinstance(v, list) and len(v) == 7
                    and all(isinstance(x, (int, float)) and math.isfinite(x) for x in v)}
            future[key] = {
                "filters": screen({k: v for k, v in arms.items() if k in
                    ("FULL", "WITHOUT_RR1", "WITHOUT_CHASE8", "WITHOUT_ATR", "ATR_CHASE")}, "FULL"),
                "timing": screen({k: v for k, v in arms.items() if k in
                    ("RR1", "DELAY5_RR1", "DELAY10_RR1", "DELAY15_RR1", "RETEST_RR1")}, "RR1")}
    econ = {}
    audit405 = timing.get("audit405") or {}
    if audit405.get("policy") == "canonical-economics-405-v1" and audit405.get("automaticPromotion") is False:
        for key, cell in audit405.get("cells", {}).items():
            if not key.startswith("TRAIN/"):
                continue
            arms = {k: dict(zip(("expected", "n", "skipped", "missing", "net", "stress", "wins"), v[:7]))
                    for k, v in cell.items() if isinstance(v, list) and len(v) == 10
                    and all(isinstance(x, (int, float)) and math.isfinite(x) for x in v)}
            # Complete common opportunity denominator only; no holdout or portfolio qualification.
            econ[key] = screen(arms, "RR1_CONTROL")
    direction = {}
    audit406 = timing.get("audit406") or {}
    if audit406.get("policy") == "direction-entry-406-v1" and audit406.get("automaticPromotion") is False:
        for key, cell in audit406.get("cells", {}).items():
            if not key.startswith("TRAIN/"):
                continue
            arms = {k: dict(zip(("expected", "n", "skipped", "missing", "net", "stress", "wins"), v[:7]))
                    for k, v in cell.items() if isinstance(v, list) and len(v) == 10
                    and all(isinstance(x, (int, float)) and math.isfinite(x) for x in v)}
            direction[key] = screen(arms, "CONTROL")
    return {"state": "TRAIN_DIAGNOSTIC_ONLY", "sourceSlot": timing.get("slot"),
            "optuna": optuna.__version__, "historicalGroupSource": historical, "prospectiveInstrumentSide": future, "economics405Train": econ, "direction406Train": direction,
            "newsAssociationExisting15m": (data.get("entryAudit") or {}).get("news", []),
            "newsAssociation403Train": {k:v for k,v in audit.get("news", {}).items() if k.startswith("TRAIN/")},
            "fundingVerified": False, "ordersSent": 0, "promotion": False, "independentValidation": False}


def volume_screen404(data):
    """Fixed recorded fill filter hypotheses, not a reconstruction of missed entries."""
    optuna.logging.set_verbosity(optuna.logging.WARNING)
    if data.get("policy") != "volume-replay-404-v1" or data.get("ordersSent") != 0:
        raise ValueError("VOLUME_SCOPE")
    arms = ("CONTROL", "OUTSIDE_VALUE_MID", "DAY_DIRECTION", "BOTH")
    def admitted(r, arm):
        same = r["regime"] == "BALANCE" or r["regime"] == ("TREND_UP" if r["direction"] == "LONG" else "TREND_DOWN")
        return arm == "CONTROL" or arm == "OUTSIDE_VALUE_MID" and r["mid"] is True or arm == "DAY_DIRECTION" and same or arm == "BOTH" and same and r["mid"] is True
    def totals(rows):
        return {k: {"expected": len(rows), "admitted": sum(admitted(r, k) for r in rows),
                    "net": sum(r["net"] for r in rows if admitted(r, k)),
                    "stress": sum(r["stress"] for r in rows if admitted(r, k))} for k in arms}
    scopes = {}
    for direction in ("LONG", "SHORT"):
        groups = {}
        for phase in ("TRAIN", "HOLDOUT"):
            full = [r for r in data["reports"] if r["phase"] == phase and r["direction"] == direction]
            # Common complete context for EVERY arm, including control.
            rows = [r for r in full if r["profile"] and r["mid"] is not None and r["regime"] != "UNKNOWN"]
            groups[phase] = {"sample": len(full), "complete": len(rows), "days": len(set(r["day"] for r in rows)), "arms": totals(rows)}
        a, b = groups["TRAIN"], groups["HOLDOUT"]
        out = {"state": "INSUFFICIENT_COMPLETE_SAMPLE", "train": a, "holdout": b}
        eligible = [k for k in arms[1:] if a["complete"] >= 20 and a["arms"][k]["admitted"] >= 10]
        if eligible and b["complete"] >= 20 and a["days"] >= 2 and b["days"] >= 2:
            study = optuna.create_study(direction="maximize", sampler=optuna.samplers.GridSampler({"arm": eligible}, seed=404))
            study.optimize(lambda t: a["arms"][t.suggest_categorical("arm", eligible)]["stress"] / a["complete"], n_trials=len(eligible), timeout=5, n_jobs=1)
            key = study.best_params["arm"]
            def passes(g):
                m = g["arms"][key]
                return m["admitted"] >= 10 and m["net"] > 0 and m["stress"] > 0 and m["stress"] > g["arms"]["CONTROL"]["stress"]
            out.update(state="REQUIRES_PROSPECTIVE_VALIDATION" if passes(a) and passes(b) else "NOT_QUALIFIED",
                       trials=len(study.trials), arm=key)
        scopes[direction] = out
    return {"state":"HISTORICAL_FILTER_SCREEN_ONLY","optuna":optuna.__version__,"sampled":data["sampled"],"requests":data["requests"],"reasons":data["reasons"],"byDirection":scopes,"independentValidation":False,"fundingVerified":False,"ordersSent":0,"promotion":False}


if __name__ == "__main__":
    try:
        if len(sys.argv) == 3 and sys.argv[1] == "--volume-404":
            with open(sys.argv[2], encoding="utf-8") as f:
                print("WEEX_OPTUNA_VOLUME_404 " + json.dumps(volume_screen404(json.load(f)), allow_nan=False))
            sys.exit(0)
        if len(sys.argv) > 1 and sys.argv[1] == "--timing-403":
            if len(sys.argv) == 3:
                with open(sys.argv[2], encoding="utf-8") as f:
                    data = json.load(f)
            else:
                with urllib.request.urlopen(URL, timeout=20) as r:
                    body = r.read(15_000_001)
                    if len(body) > 15_000_000:
                        raise ValueError("SIZE_LIMIT")
                    data = json.loads(body)
            report = timing_screen403(data)
            print("WEEX_OPTUNA_TIMING_403 " + json.dumps(report, allow_nan=False))
            if report["state"] == "UNAVAILABLE":
                sys.exit(1)
            sys.exit(0)
        if len(sys.argv) > 2 and sys.argv[1] == "--rejected-structure":
            with open(sys.argv[2], encoding="utf-8") as f:
                print("WEEX_OPTUNA_STRUCTURE_399 " + json.dumps(rejected_structure_grid399(json.load(f)), allow_nan=False))
            sys.exit(0)
        if len(sys.argv) > 2 and sys.argv[1] == "--recorded-entry":
            with open(sys.argv[2], encoding="utf-8") as f:
                data = json.load(f)
                tag = "WEEX_OPTUNA_DIRECTION_406" if data.get("policy") == "direction-replay-406-v1" else "WEEX_OPTUNA_ECONOMICS_405" if data.get("policy") == "economics-replay-405-v1" else "WEEX_OPTUNA_JOINT_402" if data.get("policy") == "joint-replay-402-v1" else "WEEX_OPTUNA_ENTRY_398"
                print(tag + " " + json.dumps(recorded_entry_grid398(data), allow_nan=False))
            sys.exit(0)
        if len(sys.argv) > 1:
            with open(sys.argv[1], encoding="utf-8") as f:
                data = json.load(f)
        else:
            with urllib.request.urlopen(URL, timeout=20) as r:
                body = r.read(15_000_001)
                if len(body) > 15_000_000:
                    raise ValueError("SIZE_LIMIT")
                data = json.loads(body)
        print("WEEX_PRELIMINARY_OPTUNA_397 " + json.dumps(evaluate(data), allow_nan=False))
    except Exception as e:
        print("WEEX_PRELIMINARY_OPTUNA_397 " + json.dumps({"state": "UNAVAILABLE", "reason": type(e).__name__}))
        if len(sys.argv) > 1 and sys.argv[1] in ("--timing-403", "--volume-404"):
            sys.exit(1)

