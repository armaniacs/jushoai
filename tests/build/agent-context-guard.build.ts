import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';

// Guards for invariants that used to live only as prose in AGENTS.md /
// CONTEXT.md. Each test fails with an actionable message so an agent can fix
// the violation without reading deleted prose.

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });

const srcFiles = (): string[] => walk('src').filter((f) => f.endsWith('.ts'));

const stripComments = (text: string): string =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^\S:])\/\/.*$/gm, '$1');

describe('agent-context guards', () => {
  // core/ is pure: DOM, LLM, network, and entrypoint code must not leak in.
  // Replaces CONTEXT.md / AGENTS.md prose about core purity.
  it('src/core imports nothing from dom, llm, ai, content, entrypoints, or ui', () => {
    const hits: string[] = [];
    for (const file of srcFiles().filter((f) => f.startsWith('src/core'))) {
      const src = readFileSync(file, 'utf8');
      for (const m of src.matchAll(/(?:import|export)[^;]*?from\s*['"]([^'"]+)['"]/g)) {
        const spec = m[1] ?? '';
        if (
          /(^|\/)(dom|llm|ai|content|entrypoints|ui)(\/|$)/.test(spec) ||
          spec.startsWith('../dom') ||
          spec.startsWith('../llm') ||
          spec.startsWith('../ai') ||
          spec.startsWith('../content') ||
          spec.startsWith('../entrypoints') ||
          spec.startsWith('../ui')
        ) {
          hits.push(`${file}: imports ${spec}`);
        }
      }
    }
    expect(hits).toEqual([]);
  });

  // UI must use textContent, never innerHTML, for page-derived strings.
  it('src contains no innerHTML usage (comments ignored)', () => {
    const hits: string[] = [];
    for (const file of srcFiles()) {
      const code = stripComments(readFileSync(file, 'utf8'));
      if (/\.innerHTML\s*(=|\()/.test(code)) hits.push(file);
    }
    expect(hits).toEqual([]);
  });

  // Value injection into *page fields* goes through the prototype setter in
  // dom/fill.ts so React/Vue trackers see the change. Direct `.value =` in the
  // injection paths (dom/, content/) regresses to a silent no-op in
  // frameworks. Own UI (ui/, entrypoints/options) builds its own controls and
  // is out of scope here.
  it('no direct .value assignment in src/dom or src/content except dom/fill.ts', () => {
    const hits: string[] = [];
    for (const file of srcFiles()) {
      if (!(file.startsWith('src/dom') || file.startsWith('src/content'))) continue;
      if (file.endsWith('src/dom/fill.ts')) continue;
      const code = stripComments(readFileSync(file, 'utf8'));
      for (const m of code.matchAll(/\.value\s*=\s*[^=]/g)) {
        const ctx = code.slice(Math.max(0, (m.index ?? 0) - 40), (m.index ?? 0) + 40);
        hits.push(`${file}: ...${ctx.replace(/\s+/g, ' ')}...`);
      }
    }
    expect(hits).toEqual([]);
  });

  // Task IDs belong in the PBI ledger, not in code comments.
  it('src contains no PBI-XXX task IDs', () => {
    const hits: string[] = [];
    for (const file of srcFiles()) {
      const src = readFileSync(file, 'utf8');
      const m = src.match(/PBI-\d+/);
      if (m) hits.push(`${file}: ${m[0] ?? ''}`);
    }
    expect(hits).toEqual([]);
  });

  // Dependency mirror policy: package-lock resolved URLs and .npmrc registry
  // stay pinned to the same mirror; integrity hashes guard tampering.
  it('lockfile resolved URLs match the .npmrc registry host', () => {
    const npmrc = readFileSync('.npmrc', 'utf8');
    const reg = npmrc.match(/^registry=(.+)$/m)?.[1]?.trim();
    expect(reg).toBeTruthy();
    const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
    const pkgs = lock.packages ?? {};
    const bad: string[] = [];
    let checked = 0;
    for (const [name, meta] of Object.entries<{ resolved?: string }>(pkgs)) {
      if (name === '') continue;
      const resolved = (meta as { resolved?: string }).resolved;
      if (!resolved) continue;
      checked++;
      if (!resolved.startsWith(reg!)) bad.push(`${name}: ${resolved}`);
    }
    expect(checked).toBeGreaterThan(0);
    expect(bad.slice(0, 5)).toEqual([]);
  });

  // content/ seams speak ports, not real modules: store and DOM-impl value
  // imports live only in the two wiring modules (flow-state reads,
  // fill-session writes). Everything else injects through content/ports, and
  // the entrypoint wires the real modules once. Type-only imports stay free:
  // they name slots without creating runtime edges.
  it('src/content micro-modules import no store or DOM-impl modules (ports only)', () => {
    const allowed = new Set(['src/content/fill-session.ts', 'src/content/flow-state.ts']);
    const banned = [
      '../storage', '../kv-store', '../mapping-store',
      '../approval-store', '../assignment-store', '../dom/fill',
    ];
    const hits: string[] = [];
    for (const file of srcFiles().filter((f) => f.startsWith('src/content/') && !allowed.has(f))) {
      const code = stripComments(readFileSync(file, 'utf8'));
      for (const m of code.matchAll(/(?:import|export)(?!\s+type)[^;]*?from\s*['"]([^'"]+)['"]/g)) {
        const spec = m[1] ?? '';
        if (banned.includes(spec)) hits.push(`${file}: imports ${spec}`);
      }
    }
    expect(hits).toEqual([]);
  });
});
