# #404 volume-context / regime extension
Extends the existing canonical timing and #403 evidence journal. No second
execution engine or wallet; no new recurring requests, paid calls, or cron.

- Retain the prior two completed UTC calendar model-session profiles from
  existing native 15m candles. Exact expected intervals from the existing
  #367 session function; missing/duplicate bars and ambiguous POC are unknown.
  Candle typical-price volume histogram (48 bins, 70% contiguous value area)
  is explicitly approximate, not verified trade-at-price/footprint. No
  weekly VPOC claimed. Non-24h instruments may lack complete model-session data.
- Prior-day regime uses two complete profiles (body, directional POC migration,
  overlap). Mixed/unknown separate. Current M5/M15 regime reuses V110 classifier;
  accumulate 60 real M5 bars from existing closed minute data, do not synthesize.
- Confirm closed pullback/continuation or 3-bar acceptance, separate retest,
  later breakout with volume and actual taker ratio. Signal receipts alone
  are not fills. No new canonical IDs generated; existing candidate paths only.
- Same existing RR1 entry and cost model. Compare central value-area exclusion,
  regime, confirmed setup, closest prior profile level as target, and existing
  next-bar 1R protection. Keep original stop and H30; no extension, same entry,
  no TP if nearest level cannot support net RR1. No forced trades.
- Separate per-symbol/side and regime/group aggregates with chronological
  TRAIN/HOLDOUT/FORWARD (including phase-boundary exclusion). Known skip versus
  unknown separate. Existing daily ASTRA brief gets bounded TRAIN-only rows.
- Historical #404 screen: selected closed journal fills, same completed profile
  helper, up to 24 symbol-days/48 historical requests, chronological TRAIN and
  HOLDOUT. Filter replay only (actual recorded PnL), not new entry reconstruction.
  Optuna grid only with complete matched denominators and sufficient days.
  Actual fees/funding/liquidation and profit not validated.
- No active strategy promotion, change or risk increase. #401/#402 horizons,
  #403 audit, funding/hedge studies, balance and ledger remain separate.
