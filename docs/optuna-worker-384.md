# Owner-controlled Optuna worker
This is a research-only offline worker, not a trading bot. No actual order path,
no API key for an exchange, no capital or settings changes. It is not a running
service merely because the repository contains this file.

The existing Vercel market-memory cron collects prospectively. The worker checks
the public status before any private read. A full valid 10080-minute TRAIN window
is required; it streams exact private observations, checks 10080 study and 10079
pilot transitions, verifies a rollover seed against its predecessor, and never
loads the HOLDOUT window. It runs actual Python Optuna on aggregates only and
publishes an immutable private report with readback, including valid no-winner
outcomes. The existing hourly intake independently checks the report against TRAIN
and queues only supported research hypotheses; it cannot switch live strategies.

## Install on an already-authorized trusted Linux host (not GitHub CI)
- Checkout the approved release at the same code revision as the replayed data.
  Upgrade code only following safety review; if kernel parity fails, stop.
- Install project Node dependencies and Python virtual environment with
  `python3 -m venv .venv-optuna` and
  `.venv-optuna/bin/pip install -r requirements-optuna-384.txt`.
- Set `WEEX_OPTUNA_PYTHON` to that venv's absolute python path.
- Supply the existing authorized private Blob token only in a local owner-readable
  (0600) environment file. Do not copy tokens or private batches to GitHub,
  ChatGPT, logs or automated build runners. No exchange keys are needed.
- Set `WEEX_OPTUNA_STATE_DIR` to a private absolute owner-owned folder with
  permissions 0700. Each epoch has a durable exclusive attempt marker.
- Run `node scripts/weex-optuna-worker-384.mjs --check` (public, no Blob reads).
- Run `node scripts/weex-optuna-worker-384.mjs --run` from the trusted host
  only. This will wait without reads until the full clean TRAIN is available.
- Schedule the exact command hourly with the host's service manager. For example
  a dedicated unprivileged user systemd oneshot service and timer (adjust paths):

```ini
# ~/.config/systemd/user/weex-optuna.service
[Unit]
Description=WEEX private exact replay/Optuna (research only)
[Service]
Type=oneshot
WorkingDirectory=/absolute/path/to/weex-radar
EnvironmentFile=/absolute/private/weex-optuna.env
ExecStart=/absolute/path/to/node scripts/weex-optuna-worker-384.mjs --run
UMask=0077
TimeoutStartSec=6h
NoNewPrivileges=true
```

```ini
# ~/.config/systemd/user/weex-optuna.timer
[Unit]
Description=Check complete WEEX TRAIN every hour
[Timer]
OnCalendar=hourly
Persistent=true
[Install]
WantedBy=timers.target
```

Use `systemctl --user daemon-reload` then
`systemctl --user enable --now weex-optuna.timer`; the host must remain on and
the user service manager must run. Verify timer and service status locally.
A complete run can read 10080 private snapshots, plus one predecessor and report
reads; this may incur Blob/data costs. Review available budget before enabling.
If a run is blocked, inspect its local report and resolve the cause before
removing that epoch's marker to retry. Never bypass parity, fill missing batches,
or publish a replacement report over the immutable original. No new Vercel cron
or cloud compute is created by this release.
