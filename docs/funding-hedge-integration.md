# Funding / beta hedging — improvement within existing MEGA PRO BRAIN

No new repository, wallet, trading bot, schedule, portfolio reset or real order.
The new research code is called at the last-priority stage of the existing
market-memory minute cycle, only within its time budget. It reuses the already
collected WEEX funding schedule and rates, canonical candidate plan, fees,
synchronized minute bars and book spread. Existing selection, 30m exits and
paper ledger are unchanged until independent evidence supports a change.

1. Existing canonical candidates: report expected funding charge for 30/120m,
   and conservative adjusted planned reward/risk. Never count forecast income
   as earned money or a reason to admit a trade.
2. Matched beta-adjusted BTC/altcoin pairs: frozen causal 100m fit, subsequent
   20m residual z, correlation >= .8, beta .5–4, abs z >= 1.5. Compare beta
   weighted, dollar-equal and same-gross BTC-only reference over 30/120m.
   One active observation, no overlapping pair experiments, exact future
   closed bars, public futures API fee plus observed spread and explicit
   modeled slippage; extra 10 bps stress. Funding and actual fills not verified.
   Skip known scheduled settlements and mark uncertainty/missing coverage
   rather than assign zero. Direction is symmetric; no live position.
3. Optional WEEX SPOT quote monitor: official public spot book ticker BTC/ETH
   only if WEEX_HEDGE_SPOT_READ=true and existing cron has enough time.
   No Binance quote substitution, no margin moves, no new account. Synchronized
   indicative spot/future basis & annualized next forecast; spot fees and
   actual funding unknown. No executable carry portfolio yet.
4. ASTRA existing paid daily brief: bounded TRAIN-only aggregates if space and
   enough data, no additional model call, no HOLDOUT access. Optuna current
   candidate catalog is unchanged; future paired net-with-funding executable
   replay must be validated before adding search arms.
5. Existing private minute checkpoint includes observer data opportunistically.
   Storage limit pauses optional study without altering the historical core.
   Kill switch WEEX_HEDGE_RESEARCH_DISABLED=true; no new scheduled jobs.
   Review observed schedule, missing data and actual fees before using evidence.
6. No tokenized stock hedge or dividend double-yield claim: broker account,
   underlying match, corporate actions, session gaps, margin and executable
   funding records need independent verification. Coin-M availability and
   unified margin are not assumed. No automatic transfers/rollback of real legs.

Seven-day TRAIN and 120-minute embargo to HOLDOUT; no automatic promotion.
Costs, actual funding, asymmetric margin, risk of liquidation and execution are
not yet validated. This is a conservative evidence path within the same radar.
