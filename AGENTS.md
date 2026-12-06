# AGENTS.md

This file guides AI coding agents working in this repo.

## Purpose

Japanese-form (name/kana/split-address) filler, Chrome extension (MV3). Rules classify first; LLM only for low-confidence fields. Profile values never leave the machine except field metadata to the user-selected provider.

## How to work

- Implementation: prefer subagent-driven (one task per subagent); brief/report/progress under `.superpowers/sdd/`. Hosts without subagents: say so first, then proceed directly.
- Paths: pass repo-absolute paths (`/Users/yaar/Playground/JushoAI/...`); do not `cd` (cwd drifts under `tmp/`).
- Verify: `make check` (typecheck + lint + test + both builds + manifest/web-ext). Full: `make check-all` (+ site + both real-browser E2E). Targeted: `npx vitest run <file>` / `-t "<name>"`.
- Invariants are enforced by tests/lints, not prose: `tests/build/agent-context-guard.build.ts` (core purity, no innerHTML, native-setter fill path, no PBI-IDs in `src/`, mirror pin), `.oxlintrc.json` (vocab-layer import cycle), `make eval` (fails without a `PIN_TABLE` row).

## Pointers (read on demand, not all up front)

- Domain terms: `CONTEXT.md`. Primary design: `docs/superpowers/specs/2026-10-03-jushoai-design.md`, `docs/superpowers/specs/2026-10-04-cloud-llm-providers-design.md` (+ matching `plans/`). Other `docs/`/`plans/`/`pbi/` history is not required reading.
- Fixture workflow: `make addurl URL=<url>` (wires `tests/target-url.md`, fixture, cases); radio/checkbox/hidden/type rules are encoded in `scripts/add-fixture.mjs`. Corpus save gate: `sample-corpus-gate` skill.
- Knowledge graph: `graphify-out/` (`query`/`path`/`explain` before broad reads; `graphify update .` after code changes).

## Non-negotiables (judgment calls tests cannot decide)

- Privacy: LLM classifies only, never invents values; filled-field metadata only, values never sent.
- Safety: fill only via approved preview; never overwrite typed input; `maxlength` overruns warn, never truncate.
- Dependencies: mirror stays (`npm.flatt.tech`; integrity hashes verify); do not re-resolve the lockfile upstream except as a temporary outage fallback, then revert.
