# #402 · joint entry/exit evidence, not a portfolio switch

Extends #398's exact recorded-entry replay, the existing unified paper
kernel and #401's bounded historical job. No new ledger, cron, market
subscription, paid call, or changes to the owner active policy/history.

* Fixed grid: first fully future minute, original planned minute, +5/+10/+15
  from plan, or closed five-minute retest; each crossed with actual-fill H30,
  H60, H120 or trailing H120. All alternatives retain the original direction,
  stop/target, modeled all-in costs, 8bps chase cap and net RR >= 1. Dollar
  notional is capped by the original notional and stop-risk budget; +10bps
  stress is an explicit scenario, not an actual funding calculation.
  A retest is a confirmed pullback/reclaim proxy, not guaranteed passive fill.
* Exact recorded BASE_30 parity is mandatory. Missing/conflicting bars or
  incomplete simulated paths are unavailable, not zero wins. True no-entry
  decisions count as zero on the paired opportunity. No hindsight direction
  reversal or pre-observation fill, no changing historical balance.
* Fixed chronological split before fetching prices; maximum 136-minute
  outcome window and 28-minute pre-context disjoint across split. At most
  24 records per side and phase, round-robin across configured symbols before
  repeating, up to 192 public requests with no retries and 140s deadline.
* Existing Optuna categorical selector is applied to separate LONG/SHORT
  aggregates and all 60 symbol/side cells. No pooled winner is transferred to
  instruments. Report eligible, sampled, measured, missing, and insufficient
  samples. TRAIN chooses once; subsequent historical holdout only checks
  that arm. This is a retrospective screen selected on prior closed fills,
  not independent prospective performance or a complete opportunity census.
* Reuses the existing hourly closed-ledger replay, at most four causal
  comparisons in the already-loaded archive, no new read. Compact sparse
  results are omitted if they would threaten the existing 64KiB report limit.
  No sampled row is not a zero-profit outcome.
* Funding, live price/fill, spread at alternate execution, liquidation and
  portfolio overlap are not verified; full independent prospective
  validation and portfolio/risk gates remain mandatory. No change to #396–399
  candidate gates. Keep failed studies rejected.
* Further work: full missed-move market census and receipt alignment
  (especially BTC), independent news-ablation experiments on timestamped
  observations, separate funding/hedge cohorts. No historical headline may
  be treated as known before its actual first observation. Don't pass
  historical holdout results into the paid ASTRA TRAIN brief.
