# #374 read-only production evidence for #373 execution research
Snapshot 2026-12-15 14:58–14:59 UTC (15:58–15:59 Berlin), production commit 5f4f781. Existing evolution-status response, no added collector or order. 120 closed paper positions; 250 initial, 244.247502 balance before funding; zero real orders. This is retrospective TRAIN/diagnostic data, not independent validation.

## Existing older profitStudy, TRAIN (14:58)
Same 1669 expected opportunities, 773 measured for each of BASE_30, H15, H60, H120, H240; 896 skipped and no missing. Mean modeled net bps per executed opportunity: -25.0012, -26.7231, -20.5130, -15.9555, -10.4496 respectively. H240 reduces modeled loss magnitude versus BASE_30 by 58.2%, not profitable. Gross/cost per measured observation at H240: +17.4846 / 27.9342 bps. BASE_30 gross only +2.9330 bps. Do not equate these per-opportunity models to portfolio USD; longer holds alter concurrent risk, available capital and funding. Compare H120/H240 on frozen portfolio-equivalent independent data, do not change open positions or remove stop protection.

## #370 (14:58)
155 resolved opportunities; BASE_30 and ATR_COST each 5 measured; ATR_COST rejects 104 as LOW_ATR_VS_COST. ATR_RETEST_120 and ATR_MAKER_120 each 1 measured; no HOLDOUT or FORWARD, all eight candidate groups TRAIN_COLLECTING, none promoted. Maker modeled using minute candles, not queue execution. Do not relax ATR gates solely to increase count. First verify costs, potential movement, and missing fill evidence.

## Same-price fee-only sensitivity on 120 closed ledger rows (14:59)
Gross $1.824410; current modeled net -$5.752498. Using current public manual reference fee rates per symbol and both entry and exit notionals, Taker/Taker fees $4.378942 -> -$2.554531; Maker/Taker fees $2.756749 -> -$0.932339; Maker/Maker fees $1.134751 -> +$0.689660. These are hypothetical fee-only results, exclude spread/slippage/funding, assume identical fills, and are not historical account rates. Break-even all-in modeled cost on actual journal 6.665745 bps over entry notional. Existing capture has minute REST book snapshots and aggregate candle volume, not verified per-order queue/trade events. Realistic Maker needs independently verified ordered public depth/trade capture, not a candle replay; no new paid collector authorized here.

## Correlation
Existing independent comparator reports 150 measured opportunities blocked for concentration, 36 winners, 114 losers, -3785.5671 bps total modeled net. This is not a portfolio counterfactual, but no evidence to relax the guard now. Preserve current correlation rules.

## Decision
No promotion of #373, no change to #374 trading policy. Priority: combined cost and H120/H240 analysis on common frozen anchors with actual funding and portfolio parity; avoid false improvement by skipping opportunities. Keep full journal, existing 31-market scanner, ASTRA daily policy, risk, balance, ntfy, and real orders disabled. Use existing replay/export tooling; private historical full data/queue capture not available in the read-only status endpoint. The draft's synthetic tests do not establish profitability.
