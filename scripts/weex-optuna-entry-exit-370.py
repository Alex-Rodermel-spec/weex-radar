"""Finite Optuna grid on exact #370 TRAIN replay only. Never write live settings."""
import json
import math
import sys
import re

GROUPS = {f"{g}/{d}" for g in ("CRYPTO", "METALS", "FX", "EQUITY") for d in ("LONG", "SHORT")}
ARMS = ("ATR_COST", "ATR_CHASE_ROOM_30", "ATR_DIRECT_120", "ATR_RETEST_60", "ATR_RETEST_120", "ATR_RETEST_240", "ATR_RETEST_DECAY_120", "ATR_RETEST_PROTECT_120")
def numeric(m, keys):
    return isinstance(m, dict) and all(type(m.get(k)) in (int,float) and math.isfinite(m[k]) for k in keys)
def screen(m):
    if not numeric(m, ("expected","measured","paired","missing","pairedNet","pairedStress")):
        return False
    n=m["expected"]
    return n>0 and 100<=m["measured"]<=n and .95*n<=m["paired"]<=n and 0<=m["missing"]<=.05*n and isinstance(m.get("days"),list) and len(set(m["days"]))>=3 and m["pairedNet"]>0 and m["pairedStress"]>0
def qualifies(m):
    return screen(m) and numeric(m,("net","stress","gains","losses")) and m["net"]>0 and m["stress"]>0 and m["losses"]>0 and m["gains"]/m["losses"]>=1.25
def research(report):
    if report.get("policy")!="entry-exit-train-370-v1" or report.get("phase")!="TRAIN" or report.get("holdoutExposed") is not False or report.get("ordersSent")!=0 or report.get("automaticPromotion") is not False or set(report.get("groups",{}))!=GROUPS or not re.fullmatch(r"[a-f0-9]{64}",report.get("sourceSha256","")):
        raise ValueError("REQUIRE_EXACT_TRAIN_ONLY_REPORT")
    complete=report.get("complete") is True
    if complete and (report.get("checked")!=10080 or report.get("pilotChecked")!=10079 or report.get("last")-report.get("first")!=10079*60000):
        raise ValueError("INCOMPLETE_SOURCE")
    out={"policy":"entry-exit-optuna-370-v1","phase":"TRAIN","sourceSha256":report["sourceSha256"],"complete":complete,"state":"RESEARCH_ONLY" if complete else "TRAIN_INCOMPLETE","groups":{},"holdoutExposed":False,"ordersSent":0,"automaticPromotion":False}
    if complete:
        out.update(sourceStart=report['first'],sourceEnd=report['last'])
    diagnostic=report.get('portfolioDiagnostic372')
    if isinstance(diagnostic,dict) and diagnostic.get('purpose')=='RETROSPECTIVE_BEFORE_370_NOT_HOLDOUT' and diagnostic.get('cutoff')==report.get('first') and diagnostic.get('fundingVerified') is False and diagnostic.get('changesPortfolio') is False and numeric(diagnostic,('n','wins','netUSD','grossUSD','costUSD')) and 0<=diagnostic['wins']<=diagnostic['n']:
        out['portfolioDiagnostic372']={k:diagnostic[k] for k in ('purpose','cutoff','n','wins','netUSD','grossUSD','costUSD','fundingVerified','changesPortfolio')}
    for key in sorted(GROUPS):
        g=report["groups"][key]
        item={"nomination":None,"state":"COLLECTING" if not complete else "NO_COST_ADVANTAGE"}
        out["groups"][key]=item
        if not complete or not screen(g.get("ATR_COST")): continue
        if any(a not in g for a in ARMS): raise ValueError("MISSING_ARM")
        import optuna
        optuna.logging.set_verbosity(optuna.logging.WARNING)
        study=optuna.create_study(direction="maximize",sampler=optuna.samplers.GridSampler({"arm":list(ARMS)},seed=370))
        def objective(trial):
            m=g[trial.suggest_categorical("arm",list(ARMS))]
            if not qualifies(m): raise optuna.TrialPruned()
            return m["stress"]/m["expected"]
        study.optimize(objective,n_trials=len(ARMS),n_jobs=1)
        trials=[t for t in study.trials if t.state==optuna.trial.TrialState.COMPLETE]
        item.update(trials=len(study.trials),qualified=len(trials),state="NO_TRAIN_WINNER")
        if trials:
            t=sorted(trials,key=lambda t:(-t.value,t.params["arm"]))[0]
            item.update(nomination=t.params["arm"],state="REQUIRES_HOLDOUT_FORWARD_PORTFOLIO",stressPerOpportunityBps=t.value)
    return out
if __name__=="__main__":
    if len(sys.argv)!=3: raise SystemExit("Usage: python scripts/weex-optuna-entry-exit-370.py train.json nomination.json")
    with open(sys.argv[1],encoding="utf-8") as f: r=research(json.load(f))
    with open(sys.argv[2],"x",encoding="utf-8") as f: json.dump(r,f,indent=2,allow_nan=False)
    print(json.dumps(r,allow_nan=False))
