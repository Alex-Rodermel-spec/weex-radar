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
