"""Synthetic only. No credentials, real market data or external reports."""
import importlib.util
from pathlib import Path
import optuna

path = Path(__file__).with_name("weex-optuna-entry-exit-370.py")
spec = importlib.util.spec_from_file_location("weex_optuna_370", path)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
assert optuna.__version__ == "4.6.0"
start = 1797487200000
m = dict(expected=120, measured=110, paired=120, missing=0, net=250,
         stress=120, gains=300, losses=50, pairedNet=200, pairedStress=100, days=[1, 2, 3])
groups = {g: {a: dict(m, pairedStress=-1) for a in module.ARMS} for g in module.GROUPS}
groups["CRYPTO/LONG"]["ATR_COST"] = dict(m, stress=60)
groups["CRYPTO/LONG"]["ATR_RETEST_120"] = dict(m)
synthetic = dict(policy="entry-exit-train-370-v1", phase="TRAIN", complete=True,
                 holdoutExposed=False, ordersSent=0, automaticPromotion=False,
                 checked=10080, pilotChecked=10079, first=start,
                 last=start+10079*60000, sourceSha256="a"*64, groups=groups)
result = module.research(synthetic)
winner = result["groups"]["CRYPTO/LONG"]
assert winner["nomination"] == "ATR_RETEST_120"
assert winner["trials"] == len(module.ARMS)
assert winner["state"] == "REQUIRES_HOLDOUT_FORWARD_PORTFOLIO"
assert all(v["nomination"] is None for k,v in result["groups"].items() if k != "CRYPTO/LONG")
assert result["ordersSent"] == 0 and not result["automaticPromotion"] and not result["holdoutExposed"]
print("OPTUNA 4.6.0: synthetic grid executed, winner and negative groups verified; no market result.")

# The same actual Optuna process also evaluates frozen #393 alternatives.
r = [120,110,0,120,250,120,200,100,300,50,3]
bad=[120,110,0,120,250,120,200,-10,300,50,3]
p_groups={g:{a:list(bad) for a in module.PULLBACK_ARMS} for g in module.GROUPS}
p_groups["CRYPTO/LONG"]["FULL_120"]=r
p_groups["EQUITY/LONG"]["FULL_120"]=r
p_train=dict(policy="pullback-train-393-v1",scope="RETROSPECTIVE_TRAIN_ONLY",sourceSha256=synthetic["sourceSha256"],
             sourceStart=start,sourceEnd=synthetic["last"],complete=True,checked=10080,
             coverageMissing={"CRYPTO":0,"METALS":0,"FX":0,"EQUITY":1},groups=p_groups,ordersSent=0,automaticPromotion=False)
combined=module.research(dict(synthetic,pullbackTrain393=p_train))
side=combined["pullback393"]
assert combined["groups"]["CRYPTO/LONG"]["nomination"]=="ATR_RETEST_120"
assert side["selection"]["CRYPTO/LONG"]=="FULL_120"
assert side["selection"]["EQUITY/LONG"] is None
assert all(v is None for k,v in side["selection"].items() if k!="CRYPTO/LONG")
assert not side["holdoutExposed"] and not side["automaticPromotion"] and side["ordersSent"]==0
print("OPTUNA 4.6.0: #393 synthetic paired grid verified, incomplete group blocked; no market result.")

# #402: frozen TRAIN winner must not be replaced by a HOLDOUT winner, and
# no pooled winner is transferred to a symbol lacking matching evidence.
path = Path(__file__).with_name("weex-optuna-preliminary-397.py")
spec = importlib.util.spec_from_file_location("weex_optuna_397", path)
pre = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pre)
def score(n, net, stress):
    return dict(opportunities=n,admitted=n,net=net,stress=stress,baseline=-5,baselineStress=-6)
def cohort(n, a, b):
    return dict(trainExpected=n,holdoutExpected=n,trainMeasured=n,holdoutMeasured=n,
                train={"BASE_30":score(n,-5,-6),"A":score(n,10,9),"B":score(n,5,4)},
                holdout={"BASE_30":score(n,-5,-6),"A":score(n,a,a-1),"B":score(n,b,b-1)})
empty = dict(cohort(0,0,0),ledgerTrades=0,eligible=0)
cells = {f"SYN{i}/{side}":empty for i in range(30) for side in ("LONG","SHORT")}
cells["SYN0/LONG"]=dict(cohort(24,-1,50),ledgerTrades=48,eligible=48)
joint = dict(policy="joint-replay-402-v1",ordersSent=0,automaticPromotion=False,fundingVerified=False,
             groups={"LONG":cohort(24,5,2),"SHORT":cohort(0,0,0)},byInstrumentDirection=cells,
             journal=48,eligible=48,requests=0,reasons={},cut=start)
report=pre.recorded_entry_grid398(joint)
assert len(report["byInstrumentDirection"])==60
assert report["byDirection"]["LONG"]["arm"]=="A"
assert report["byInstrumentDirection"]["SYN0/LONG"]["arm"]=="A"
assert report["byInstrumentDirection"]["SYN0/LONG"]["state"]=="NOT_QUALIFIED"
assert report["byInstrumentDirection"]["SYN0/SHORT"]["state"]=="INSUFFICIENT_MATCHED_TRAIN"
assert report["independentValidation"] is False and report["promotion"] is False
print("OPTUNA 4.6.0: #402 frozen train winner rejected on holdout; sparse cells cannot inherit pooled winner.")

# #413: bounded gaps are explicit and cannot certify a portfolio.
cov=dict(policy="bounded-train-gaps-413-v1",gapSlots=[start+60000],gapCount=1,observedCount=10079,pilotChecked=10077,minimumCoverage=.995,actualPortfolioVerified=False)
gapped=module.research(dict(synthetic,sourceCoverage=cov,pilotChecked=10077))
assert gapped["sourceCoverage"]==cov and gapped["automaticPromotion"] is False
try:
    module.research(dict(synthetic,sourceCoverage=cov))
    raise AssertionError("incorrect parity count accepted")
except ValueError:
    pass


# #426: frozen finite managed-policy TRAIN grid; incomplete positions cannot
# win, no HOLDOUT observations enter the optimizer.
path = Path(__file__).with_name("weex-optuna-managed-426.py")
spec = importlib.util.spec_from_file_location("weex_optuna_426", path)
managed = importlib.util.module_from_spec(spec)
spec.loader.exec_module(managed)
a = dict(net=-2, stress1_5=-3, drawdown=4, opportunities=5, open=0, pending=0)
b = dict(a, net=2, stress1_5=1, drawdown=3)
c = dict(b, net=6, stress1_5=4, open=1)
d = dict(b, net=3, stress1_5=2)
train = dict(phase="TRAIN", holdoutExposed=False, ordersSent=0, arms=dict(A=a, B=b, C=c, D=d))
choice = managed.train_select(train)
assert choice["candidate"] == "D" and choice["trials"] == 3 and not choice["automaticPromotion"]
assert managed.train_select(dict(train, arms=dict(A=a, B=a, C=a, D=a)))["candidate"] is None
try:
    managed.train_select(dict(train, holdoutExposed=True))
    raise AssertionError("HOLDOUT entered Optuna")
except ValueError:
    pass
print("OPTUNA 4.6.0: #426 TRAIN-only fixed grid, open positions and HOLDOUT leakage blocked.")
