"""Fixed TRAIN-only Optuna grid. No market data, HOLDOUT, credentials or orders."""
import json
import math
import sys
import optuna

ARMS = ("B", "C", "D")

def train_select(data):
    if data.get("phase") != "TRAIN" or data.get("holdoutExposed") is not False or data.get("ordersSent") != 0:
        raise ValueError("TRAIN_ONLY")
    if set(data.get("arms", {})) != {"A", *ARMS}:
        raise ValueError("INVALID_ARMS")
    arms = data["arms"]
    keys = ("net", "stress1_5", "drawdown", "opportunities", "open", "pending")
    for x in arms.values():
        if any(isinstance(x.get(k), bool) or not isinstance(x.get(k), (int, float)) or not math.isfinite(x[k]) for k in keys):
            raise ValueError("INVALID_METRICS")
    a = arms["A"]
    winners = {}
    def objective(trial):
        name = trial.suggest_categorical("arm", list(ARMS))
        x = arms[name]
        same = x["opportunities"] == a["opportunities"] and x["opportunities"] > 0
        # No winner from a censored/open portfolio or a negative stress return.
        if same and x["open"] == 0 and x["pending"] == 0 and a["open"] == 0 and a["pending"] == 0 and x["stress1_5"] > 0 and x["net"] > a["net"] and x["drawdown"] <= a["drawdown"]:
            winners[name] = x["stress1_5"] / x["opportunities"]
            return winners[name]
        return -1e30

    optuna.logging.set_verbosity(optuna.logging.WARNING)
    sampler = optuna.samplers.GridSampler({"arm": list(ARMS)}, seed=426)
    study = optuna.create_study(direction="maximize", sampler=sampler)
    study.optimize(objective, n_trials=len(ARMS))
    winner = sorted(winners, key=lambda a: (-winners[a], a))[0] if winners else None
    return {"phase":"TRAIN", "engine":"optuna-"+optuna.__version__, "trials":len(study.trials),
            "candidate":winner, "holdoutExposed":False, "ordersSent":0, "automaticPromotion":False,
            "state":"REQUIRES_LOCKED_HOLDOUT" if winner else "NO_TRAIN_CANDIDATE"}

if __name__ == "__main__":
    print(json.dumps(train_select(json.load(sys.stdin)), allow_nan=False))
