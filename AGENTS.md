# AGENTS.md

Japanese address-form filler, Chrome extension (MV3).

Verify with `make check` (or targeted: `npx vitest run <file>`). Before completing a change, run `make verify` to select and execute the required final gates from changed files (`make verify ARGS="--dry-run"` to inspect; add `--base origin/main` for branch diffs).
Invariants live in `tests/build/agent-context-guard.build.ts` + `.oxlintrc.json`, not in prose.

## Non-negotiables (untested by any automation — keep)

- Privacy: LLM classifies only; profile values never leave the machine except field metadata to the user-selected provider.
- Safety: fill only via approved preview; never overwrite typed input.
- Dependencies: mirror stays (`npm.flatt.tech`); do not re-resolve the lockfile upstream except as a temporary outage fallback.

## Development Process

- **Long-running job progress reports**: Report progress every 10 minutes for background or long-running jobs (training, evaluation, builds, large test suites, data generation, etc.). Every report must include the job start time, report time, and estimated completion time.
