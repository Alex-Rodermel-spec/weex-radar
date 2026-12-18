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
    joint = data.get("policy") == "joint-replay-402-v1"
    scopes = dict(data.get("groups", {}))
    if joint:
        cells = data.get("byInstrumentDirection", {})
        if len(cells) != 60 or data.get("ordersSent") != 0 or data.get("automaticPromotion") is not False or data.get("fundingVerified") is not False:
            raise ValueError("JOINT_SCOPE_OR_FLAGS")
        scopes.update(cells)
    for direction, group in scopes.items():
        train, holdout = group["train"], group["holdout"]
        eligible = {k: v for k, v in train.items() if k != "BASE_30" and
                    v["opportunities"] >= 20 and v["admitted"] >= max(10, .2*v["opportunities"])}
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
        eligible = {k:v for k,v in group["train"].items() if v["opportunities"] >= 20 and v["admitted"] >= max(10, .2*v["opportunities"])}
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
                "fundingVerified":False,"actualFillsVerified":False,"independentValidation":False,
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

if __name__ == "__main__":
    try:
        if len(sys.argv) > 2 and sys.argv[1] == "--rejected-structure":
            with open(sys.argv[2], encoding="utf-8") as f:
                print("WEEX_OPTUNA_STRUCTURE_399 " + json.dumps(rejected_structure_grid399(json.load(f)), allow_nan=False))
            sys.exit(0)
        if len(sys.argv) > 2 and sys.argv[1] == "--recorded-entry":
            with open(sys.argv[2], encoding="utf-8") as f:
                data = json.load(f)
                tag = "WEEX_OPTUNA_JOINT_402" if data.get("policy") == "joint-replay-402-v1" else "WEEX_OPTUNA_ENTRY_398"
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

