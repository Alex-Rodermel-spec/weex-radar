"""Finite cost-first Optuna research on exact #367 JS replay outputs.
No independent reimplementation of execution, no HOLDOUT input, no settings writes.
"""
import json
import math
import sys

ARMS = ("ATR_COST", "ATR_H60", "ATR_H120", "ATR_TIME_DECAY_60")
GROUPS = {f"{g}/{d}" for g in ("CRYPTO", "FX", "METALS", "EQUITY") for d in ("LONG", "SHORT")}

def qualifies(m):
    if not isinstance(m, dict):
        return False
    numeric = ("expected", "measured", "paired", "missing", "net", "stress", "pairedNet", "pairedStress", "gains", "losses")
    if any(not isinstance(m.get(k), (int, float)) or not math.isfinite(m[k]) for k in numeric):
        return False
    n = m["expected"]
    return (n > 0 and 100 <= m["measured"] <= n and .95*n <= m["paired"] <= n
            and 0 <= m["missing"] <= .05*n and len(set(m.get("days", []))) >= 3
            and min(m["net"], m["stress"], m["pairedNet"], m["pairedStress"]) > 0
            and m["losses"] > 0 and m["gains"]/m["losses"] >= 1.25)

def research(report):
    if (report.get("policy") != "profile-focused-train-368-v1" or report.get("phase") != "TRAIN"
        or report.get("holdoutExposed") is not False or report.get("automaticPromotion") is not False
        or report.get("ordersSent") != 0 or set(report.get("groups", {})) != GROUPS
        or set(report.get("screen", {})) != GROUPS):
        raise ValueError("REQUIRE_PARITY_GATED_TRAIN_REPORT")
    result = {"policy": "profile-optuna-368-v1", "phase": "TRAIN",
              "sourceSha256": report["sourceSha256"], "groups": {},
              "state": "TRAIN_INCOMPLETE" if not report.get("complete") else "RESEARCH_ONLY",
              "automaticPromotion": False, "ordersSent": 0, "holdoutPassed": False,
              "portfolioVerified": False, "actualCostsVerified": False,
              "notes": "Discrete grid only, metrics produced by the actual JS profile kernel; Maker excluded. No configuration output for activation."}
    for key in sorted(GROUPS):
        status = report["screen"][key]
        item = {"state": status, "nomination": None}
        result["groups"][key] = item
        if not report.get("complete") or status != "HORIZON_RESEARCH":
            continue
        g = (report.get("horizons") or {}).get(key)
        if not g or g.get("ATR_COST") != report["groups"][key].get("ATR_COST") or g.get("BASE_30") != report["groups"][key].get("BASE_30"):
            raise ValueError("PAIRED_UNIVERSE_MISMATCH")
        if any(a not in g for a in ARMS):
            raise ValueError("MISSING_HORIZON_ARM")
        import optuna
        optuna.logging.set_verbosity(optuna.logging.WARNING)
        study = optuna.create_study(direction="maximize",
            sampler=optuna.samplers.GridSampler({"arm": list(ARMS)}, seed=368))
        def objective(trial):
            m = g[trial.suggest_categorical("arm", list(ARMS))]
            if not qualifies(m):
                raise optuna.TrialPruned()
            return m["stress"]/m["expected"]
        study.optimize(objective, n_trials=len(ARMS), n_jobs=1)
        complete = [t for t in study.trials if t.state == optuna.trial.TrialState.COMPLETE]
        item.update(trials=len(study.trials), qualified=len(complete), state="NO_TRAIN_WINNER")
        if complete:
            best = sorted(complete, key=lambda t: (-t.value, t.params["arm"]))[0]
            item.update(state="REQUIRES_INDEPENDENT_HOLDOUT", nomination=best.params["arm"],
                        trainStressPerOpportunityBps=best.value)
    return result

if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit("Usage: python scripts/weex-optuna-profile-368.py focused-train.json nomination.json")
    with open(sys.argv[1], encoding="utf-8") as f:
        report = json.load(f)
    result = research(report)
    with open(sys.argv[2], "x", encoding="utf-8") as f:
        json.dump(result, f, indent=2, allow_nan=False)
    print(json.dumps(result, allow_nan=False))
