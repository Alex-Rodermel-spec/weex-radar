# #401 · H30 decision research, not a portfolio switch

The active owner ledger and all earlier research cohorts are unchanged.

- New fixed thresholds 10/20/40 bps net at H30, positive five-minute
  signed progress, no two consecutive adverse closes, and remaining target
  room beyond 10 bps stress. Only then keep the original bracket until a
  maximum H120 with cost-aware protection and trailing half of confirmed
  peak. No TP is moved and no stop widened. Failed recheck exits at next
  open, with the original bracket gap orders taking priority.
- Reuses the existing conservative profit-capture evaluator and hourly
  closed-ledger replay. Exact original entry price, exit reason, exit time,
  price and economics parity required. No fabricated candle or missed
  outcome. Existing 30m/60m/120m, trailing and recheck variants see the
  same observed fill and notional. Funding and actual fills unverified.
- A one-shot PR workflow compares a predeclared chronological sample
  (up to 24 for each LONG/SHORT and TRAIN/HOLDOUT combination, at most
  192 public requests, no retries, 140s deadline). Split before prices,
  120 minute nonoverlap. Reuses existing Optuna 4.6.0 categorical grid
  selector on TRAIN only; checks the frozen winner on subsequent history.
  All observations are retrospective; cannot qualify a trading policy.
  Report refused/missing and sample sizes separately. No fresh market data
  purchases, new cron, paid ASTRA calls, real orders, or balance reset.
- Prospective independent comparison and active-paper selection remain
  separate gates. Do not select or extend a live position using these
  results. If a candidate is unprofitable, keep it rejected.

Hourly output is only a single mature hour, not cumulative or proof of
portfolio returns; a missing hour is not zero P&L. Closed-fill analysis
cannot estimate missed signals or changing capital overlap.
