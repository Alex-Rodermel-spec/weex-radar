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


if __name__ == "__main__":
    try:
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
