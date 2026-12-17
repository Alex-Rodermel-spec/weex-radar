# Automatic Vercel Optuna research worker (#385)
Production-only, authenticated five-minute scheduler. The only ongoing operation
while waiting for a full clean TRAIN is a tiny private control read. An initial
one-vCPU disposable sandbox installs pinned Optuna and the Blob SDK, runs the
synthetic Python grid and JS import check, restricts network to the private
store/Blob API/status host, and verifies a tiny private control probe. No raw
market snapshots leave the Vercel project or go to CI. No exchange keys are
passed to any command.

After 10080 exact TRAIN minutes and verification of the private end checkpoint,
an immutable lock permits one sandbox per epoch. Limits: one vCPU, four hours,
10081 source reads (including predecessor if needed), 51 GB source response
bytes, 5 MB per response. Nonpersistent; no snapshots. Dependencies installed
before token passes only to the trusted process; commands never receive exchange
credentials. The existing #384 worker replays exact saved state and runs actual
Optuna. It publishes only a private aggregate nomination/no-winner report.
The existing #380 intake qualifies supported hypotheses without promotion.
Cloud scheduler stops finished sandboxes on the next five-minute check; session
TTL is a fallback. Failed parity or duplicate claim blocks, never fabricates or
automatically retries. A manually stopped sandbox stays stopped.

Production enable switch: WEEX_OPTUNA_CLOUD_ENABLED=true (no credentials in Git).
Set false and redeploy to stop launching jobs. An already-running VM can be
stopped from the Vercel dashboard. Status: /api/optuna-worker-status (sanitized).
Costs: no permanently running VM, but future private source downloads and
compute can incur additional Vercel costs. Keep within existing account limits.
A smoke proves wiring only; real profitability and full replay remain pending.
