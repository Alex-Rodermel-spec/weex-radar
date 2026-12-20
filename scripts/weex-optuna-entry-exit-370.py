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
PULLBACK_ARMS = ("BREAKOUT_30", "PULLBACK_30", "PULLBACK_120", "PULLBACK_ATR_120", "STRUCTURE_120", "PARTIAL_120", "FULL_60", "FULL_120", "FULL_240")
def pullback_qualifies(m):
    if not isinstance(m, list) or len(m)!=11 or not all(type(x) in (int,float) and math.isfinite(x) for x in m):
        return False
    return (m[0]>0 and 100<=m[1]<=m[0] and 0<=m[2]<=.05*m[0] and .95*m[0]<=m[3]<=m[0] and
            m[10]>=3 and m[9]>0 and m[8]/m[9]>=1.25 and min(m[4],m[5],m[6],m[7])>0)

def research_pullback(t, primary):
    if (t.get("policy")!="pullback-train-393-v1" or t.get("scope")!="RETROSPECTIVE_TRAIN_ONLY" or
        t.get("sourceSha256")!=primary["sourceSha256"] or t.get("sourceStart")!=primary["first"] or
        t.get("sourceEnd")!=primary["last"] or t.get("ordersSent")!=0 or t.get("automaticPromotion") is not False or
        set(t.get("groups",{}))!=GROUPS or set(t.get("coverageMissing",{}))!={"CRYPTO","METALS","FX","EQUITY"}):
        raise ValueError("PULLBACK_TRAIN_SOURCE")
    complete=t.get("complete") is True
    if complete and t.get("checked")!=10080: raise ValueError("PULLBACK_TRAIN_INCOMPLETE")
    selection={g:None for g in sorted(GROUPS)}
    import optuna
    optuna.logging.set_verbosity(optuna.logging.WARNING)
    arms=list(PULLBACK_ARMS[1:])
    for g in sorted(GROUPS):
        v=t["groups"][g]
        if set(v)!=set(PULLBACK_ARMS): raise ValueError("PULLBACK_ARM_SCHEMA")
        if not complete or t["coverageMissing"][g.split("/")[0]]!=0: continue
        study=optuna.create_study(direction="maximize",sampler=optuna.samplers.GridSampler({"arm":arms},seed=393))
        def objective(trial):
            a=trial.suggest_categorical("arm",arms)
            m=v[a]
            if not pullback_qualifies(m): raise optuna.TrialPruned()
            return m[7]/m[0]  # paired stress per identical opportunity
        study.optimize(objective,n_trials=len(arms),n_jobs=1)
        trials=[x for x in study.trials if x.state==optuna.trial.TrialState.COMPLETE]
        if trials: selection[g]=sorted(trials,key=lambda x:(-x.value,x.params["arm"]))[0].params["arm"]
    return dict(policy="pullback-optuna-393-v1",engine="OPTUNA_4.6.0_GRID",train=t,selection=selection,
                state="TRAIN_INCOMPLETE" if not complete else "TRAIN_NOMINATION_VERIFIED" if any(selection.values()) else "NO_TRAIN_WINNER",
                holdoutExposed=False,ordersSent=0,automaticPromotion=False)

def research(report):
    if report.get("policy")!="entry-exit-train-370-v1" or report.get("phase")!="TRAIN" or report.get("holdoutExposed") is not False or report.get("ordersSent")!=0 or report.get("automaticPromotion") is not False or set(report.get("groups",{}))!=GROUPS or not re.fullmatch(r"[a-f0-9]{64}",report.get("sourceSha256","")):
        raise ValueError("REQUIRE_EXACT_TRAIN_ONLY_REPORT")
    complete=report.get("complete") is True
    cov=report.get("sourceCoverage")
    pilot_expected=10079
    if cov is not None:
        first=report.get("first")
        slots=cov.get("gapSlots",[]) if isinstance(cov,dict) else []
        if type(first) is not int or not isinstance(slots,list) or not 1<=len(slots)<=50 or any(type(t) is not int or t%60000 or not first<t<first+10079*60000 for t in slots) or slots!=sorted(set(slots)):
            raise ValueError("GAP_MANIFEST")
        runs=0;run=0;last=first
        for t in slots:
            if t==last+60000:
                run+=1
                if last==first: runs+=1
            else:
                runs+=1;run=1
            if run>5: raise ValueError("GAP_RUN")
            last=t
        pilot_expected=10079-len(slots)-runs
        expected=dict(policy="bounded-train-gaps-413-v1",gapSlots=slots,gapCount=len(slots),observedCount=10080-len(slots),pilotChecked=pilot_expected,minimumCoverage=.995,actualPortfolioVerified=False)
        if cov!=expected: raise ValueError("GAP_COVERAGE")
    if complete and (report.get("checked")!=10080 or report.get("pilotChecked")!=pilot_expected or report.get("last")-report.get("first")!=10079*60000):
        raise ValueError("INCOMPLETE_SOURCE")
    out={"policy":"entry-exit-optuna-370-v1","phase":"TRAIN","sourceSha256":report["sourceSha256"],"complete":complete,"state":"RESEARCH_ONLY" if complete else "TRAIN_INCOMPLETE","groups":{},"holdoutExposed":False,"ordersSent":0,"automaticPromotion":False,"objective":"MODELED_NET_AFTER_COSTS_PLUS_10BPS_PER_FILL_STRESS_PER_OPPORTUNITY","fundingVerified":False}
    if complete:
        out.update(sourceStart=report['first'],sourceEnd=report['last'])
        if cov is not None: out['sourceCoverage']=cov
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
            return m["stress"]/m["expected"]  # modeled net minus 10 bps per measured fill; not direction or win rate
        study.optimize(objective,n_trials=len(ARMS),n_jobs=1)
        trials=[t for t in study.trials if t.state==optuna.trial.TrialState.COMPLETE]
        item.update(trials=len(study.trials),qualified=len(trials),state="NO_TRAIN_WINNER")
        if trials:
            t=sorted(trials,key=lambda t:(-t.value,t.params["arm"]))[0]
            item.update(nomination=t.params["arm"],state="REQUIRES_HOLDOUT_FORWARD_PORTFOLIO",stressPerOpportunityBps=t.value)
    if complete and cov is None and isinstance(report.get("pullbackTrain393"),dict):
        try: out["pullback393"]=research_pullback(report["pullbackTrain393"],report)
        except Exception: pass  # optional research must not block #370
    return out
if __name__=="__main__":
    if len(sys.argv)!=3: raise SystemExit("Usage: python scripts/weex-optuna-entry-exit-370.py train.json nomination.json")
    with open(sys.argv[1],encoding="utf-8") as f: r=research(json.load(f))
    with open(sys.argv[2],"x",encoding="utf-8") as f: json.dump(r,f,separators=(",",":"),allow_nan=False)
    print(json.dumps(r,allow_nan=False))


