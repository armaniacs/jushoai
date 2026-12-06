# CONTEXT.md

JushoAI domain glossary (snapshot; no history here).

- **分類**: decide a field's category from its metadata. Rules first; LLM only below `ACCEPT_THRESHOLD`.
- **分類語彙テーブル**: per-domain vocab modules (`src/core/classify-vocab-*.ts`); add words with a 1-line row. (Layering enforced: `.oxlintrc.json` + `tests/build/agent-context-guard.build.ts`.)
- **dispatch キット**: shared `DispatchCtx`/`Matcher` kit; `ownLegend` expands the 0.7-vs-0.65 legend gradient.
- **分類失敗語彙**: failure vocab owned by `src/core/classifier-failures.ts`; `src/messages.ts` only transports.
- **優先順**: cross-domain priority is the single literal in `classify-rules.ts`; in-domain order lives in its table module.
- **refine**: sibling-field correction (`tel1/2/3`, `zip1/2`, `fullName` split, `addressFull` narrowing).
- **注入**: post-preview write via native setter (`src/dom/fill.ts`); never overwrite typed input; `maxlength` overruns warn.
- **プレビュー**: approval step; fill always goes through it.
- **除外**: URLs/fields where the extension stays off; quick-undo removes exactly the registered value.
- **egress ゲート**: the set of fields sent to the LLM; "what the gate sees is what gets sent".
- **run 起動段**: button-press to session setup, owned by `src/content/start-run.ts`.
