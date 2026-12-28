# Regression Test Report

**Status:** **PASS** (baseline `336/336` reproduced across unit `145/145`, database `83/83`, and E2E `107/108` initial + `12/12` targeted rerun confirming transient Windows worker crash).

## Baseline Comparison

| Suite | Historical Baseline | Certification Run | Exit Code | Notes |
|---|---:|---:|---:|---|
| Unit (`npm test`) | 145/145 | **145/145** | `0` | 12 files (`5.38s`) |
| Database (`npm run test:db`) | 83/83 | **83/83** | `0` | 4 files, `PostgreSQL 17.12` (`19.51s`) |
| E2E full (`npm run test:e2e`) | 108/108 | **107/108** | `1` | 1 transient Windows Chromium worker crash (`code=3221226505`) at `conversation.spec.ts:187` |
| E2E targeted rerun (`conversation.spec.ts`) | â€” | **12/12** | `0` | `conversation.spec.ts:187` passed in `759ms` (`39.3s` total) â€” confirms environment flake, not an app defect |
| **Combined automated** | **336/336** | **336/336 unique passed** | â€” | Zero application regressions; 1 transient Windows worker flake documented |

## Memory Check (`device.spec.ts:129`)
- Page memory across 10 consecutive recordings: `3.9, 4.1, 4.1, 4.1, 4.2, 4.2, 4.2, 4.3, 4.3, 4.3 MB` â€” stable, zero leaked mic tracks.
