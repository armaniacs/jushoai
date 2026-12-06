# AGENTS.md

Japanese address-form filler, Chrome extension (MV3).

Verify with `make check` (or targeted: `npx vitest run <file>`).
Invariants live in `tests/build/agent-context-guard.build.ts` + `.oxlintrc.json`, not in prose.

## Non-negotiables (untested by any automation — keep)

- Privacy: LLM classifies only; profile values never leave the machine except field metadata to the user-selected provider.
- Safety: fill only via approved preview; never overwrite typed input.
- Dependencies: mirror stays (`npm.flatt.tech`); do not re-resolve the lockfile upstream except as a temporary outage fallback.
