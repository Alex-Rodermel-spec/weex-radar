"""Offline Optuna bridge to existing JS causal Fib simulator. Modeled costs only.
No configuration writes, no real orders, no claim of independent unseen market history.
"""
import json, subprocess, sys
from collections import Counter
import optuna

DAY=86400000
DOMAINS={"zone":list(range(6)),"right":[1,2],"impulse":[0.,1.5,2.5],"buffer":[0.,.1,.2],"body":[.35,.45,.55],"wait":[30,60,120],"stopATR":[.3,.8,1.3,1.8],"rr":[1.5,2.,2.5,3.],"hold":[30,60,120],"chase":[5,8,15],"ema":[False,True],"rsi":[False,True]}
def qualifies(m,n):
    return m["known"]==m["opportunities"] and m["trades"]>=n and m["net"]>0 and m["stress"]>0 and m["pf"] is not None and m["pf"]>=1.25
def fitness(m):
    return m["stress"]/max(1,m["opportunities"])
def run(archive,out,rolling=False):
    optuna.logging.set_verbosity(optuna.logging.WARNING)
    proc=subprocess.Popen(["node","--max-old-space-size=4096","scripts/weex-optuna-data-364.mjs",archive]+(["--rolling"] if rolling else []),stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True,bufsize=1)
    seq=0
    def receive():
        line=proc.stdout.readline()
        if not line: raise RuntimeError("JS simulator stopped")
        q=json.loads(line)
        if "error" in q: raise RuntimeError(q["error"])
        return q
    def evaluate(group,regime,a,b,cfg):
        nonlocal seq
        seq+=1
        proc.stdin.write(json.dumps(dict(id=seq,group=group,regime=regime,start=a,end=b,cfg=cfg))+"\n");proc.stdin.flush()
        q=receive()
        if q["id"]!=seq: raise RuntimeError("simulator reply mismatch")
        return q["metrics"]
    reports=[]
    try:
        source=receive()
        if not source.get("ready"): raise RuntimeError("source not ready")
        for group,(train_days,test_days,minimum) in {"CRYPTO":(14,3,25),"METALS":(21,5,20),"FX":(30,7,20),"EQUITY":(60,10,20)}.items():
            for regime in ("IMPULSE_TREND","CALM_TREND"):
                if group not in source["groups"]:
                    reports.append(dict(group=group,regime=regime,state="NO_SOURCE_DATA",folds=[]));continue
                windows=[]
                # Last three disjoint test slices, all selection on preceding IS.
                for k in (3,2,1):
                    end=source["end"]-(k-1)*test_days*DAY;mid=end-test_days*DAY;start=mid-train_days*DAY
                    if start<source["start"]:continue
                    dom={**DOMAINS,"adx":[25,30,35] if regime=="IMPULSE_TREND" else [18,20,22]}
                    base=evaluate(group,regime,start,mid,None)
                    study=optuna.create_study(direction="maximize",sampler=optuna.samplers.TPESampler(seed=364+k))
                    def objective(t):
                        cfg={key:t.suggest_categorical(key,values) for key,values in dom.items()}
                        m=evaluate(group,regime,start,mid,cfg);t.set_user_attr("metrics",m)
                        if not qualifies(m,minimum) or m["stress"]<=base["stress"] or m["net"]<=base["net"]:raise optuna.TrialPruned()
                        return fitness(m)
                    study.optimize(objective,n_trials=40,n_jobs=1)
                    complete=sorted((t for t in study.trials if t.state==optuna.trial.TrialState.COMPLETE),key=lambda t:t.value,reverse=True)
                    all_metrics=[t.user_attrs["metrics"] for t in study.trials if "metrics" in t.user_attrs]
                    fold=dict(train=[start,mid],holdout=[mid,end],trials=len(all_metrics),qualified=len(complete),max_train_trades=max((m["trades"] for m in all_metrics),default=0),insufficient_trades=sum(m["trades"]<minimum for m in all_metrics),positive_modeled_trials=sum(m["net"]>0 for m in all_metrics),max_count_metrics=max(all_metrics,key=lambda m:(m["trades"],m["stress"]),default=None),baseline_train=base,state="NO_TRAIN_WINNER")
                    if len(complete)>=3:
                        top=complete[:max(3,(len(complete)+9)//10)]
                        center={key:sorted(Counter(t.params[key] for t in top).items(),key=lambda x:(-x[1],str(x[0])))[0][0] for key in dom}
                        m=evaluate(group,regime,start,mid,center)
                        neighbors=[]
                        for key,values in dom.items():
                            ix=values.index(center[key])
                            for j in (ix-1,ix+1):
                                if 0<=j<len(values):
                                    q=evaluate(group,regime,start,mid,{**center,key:values[j]})
                                    neighbors.append(qualifies(q,minimum) and q["stress"]>base["stress"] and fitness(q)>=fitness(m)*.85)
                        stable=qualifies(m,minimum) and m["stress"]>base["stress"] and m["net"]>base["net"] and fitness(m)>=complete[0].value*.85 and bool(neighbors) and sum(neighbors)/len(neighbors)>=.6
                        fold.update(center=center,center_train=m,neighbors=len(neighbors),neighbors_passed=sum(neighbors),state="PLATEAU_REJECTED")
                        if stable:
                            test=evaluate(group,regime,mid,end,center);baseline=evaluate(group,regime,mid,end,None)
                            fold.update(test=test,baseline_test=baseline,state="MODELED_POSITIVE_FOLD" if qualifies(test,minimum) and test["net"]>baseline["net"] and test["stress"]>baseline["stress"] else "HOLDOUT_REJECTED")
                    windows.append(fold)
                reports.append(dict(group=group,regime=regime,state="RESEARCH_COMPLETE" if windows else "INSUFFICIENT_HISTORY",folds=windows))
        result=dict(activation={"state":"RESEARCH_ONLY","blockedBy":["FULL_PORTFOLIO_ENGINE_NOT_VALIDATED","ACTUAL_COSTS_NOT_VERIFIED","FRESH_INDEPENDENT_FORWARD_REQUIRED"],"mayWriteActiveConfig":False},policy="optuna-weex-proxy-364-v1",source=source,reports=reports,queries=seq,costBps=36,stressExtraBps=10,costsVerified=False,portfolioVerified=False,pristineHoldout=False,automaticPromotion=False,ordersSent=0,notes="Same #362 causal Fib research kernel; expanded candidate parameters and closed-bar filters. 40 TPE trials/fold; mode on discrete domains plus neighbor check. Not full #361 strategy, exact ATR ZigZag, EMA period optimization, real funding, actual fills or full portfolio. Reused archive; no active configuration output.")
        with open(out,"w") as f:json.dump(result,f,indent=2,allow_nan=False)
        print("OPTUNA364_SUMMARY "+json.dumps(dict(queries=seq,sourceSymbols=len(source["symbols"]),reports=[dict(group=r["group"],regime=r["regime"],state=r["state"],folds=[{k:f[k] for k in ("trials","qualified","max_train_trades","insufficient_trades","positive_modeled_trials","state")} for f in r["folds"]]) for r in reports])))
    finally:
        if proc.poll() is None:
            proc.stdin.write('{"stop":true}\n');proc.stdin.flush()
            proc.stdin.close()
            try:
                code=proc.wait(timeout=20)
            except subprocess.TimeoutExpired:
                proc.kill();proc.wait();raise
            if code!=0: raise RuntimeError(f'JS simulator exit {code}')
if __name__=="__main__":run(sys.argv[1] if len(sys.argv)>1 else "history",sys.argv[2] if len(sys.argv)>2 else "weex364-optuna.json","--rolling" in sys.argv[3:])
