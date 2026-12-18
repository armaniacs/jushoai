import { describe, expect, it, vi } from 'vitest';
import {
  ALL_TARGETS, allGateSelection, collectChangedPaths, parseArgs, runSelection, selectGates,
} from '../../scripts/verify-change.mjs';

describe('selectGates', () => {
  it.each([
    ['src/core/a.ts'],
    ['tests/e2e/harness.ts'],
    ['Makefile'],
    ['package.json'],
    ['package-lock.json'],
  ])('selects the full gate set for %j', (path) => {
    expect(selectGates([path]).targets).toEqual(ALL_TARGETS);
  });

  it.each([
    ['site/content/ja/guide.md'],
    ['docs/release.md'],
  ])('selects check + site for %j', (path) => {
    expect(selectGates([path]).targets).toEqual(['check', 'site']);
  });

  it.each([
    ['pbi/example.md'],
    ['README.md'],
    ['tests/core/example.test.ts'],
  ])('selects at least check for %j', (path) => {
    expect(selectGates([path]).targets).toEqual(['check']);
  });

  it('selects nothing when there are no changed files', () => {
    expect(selectGates([])).toEqual({ targets: [], reasons: {} });
  });

  it('gives the full gate precedence over site-only when both changed', () => {
    const selection = selectGates(['site/content/ja/guide.md', 'src/core/a.ts']);
    expect(selection.targets).toEqual(ALL_TARGETS);
    expect(selection.reasons.check).toContain('src/core/a.ts');
  });

  it('normalizes backslashes and leading ./ and deduplicates paths', () => {
    expect(selectGates(['./src/core/a.ts', 'src\\core\\a.ts']).targets).toEqual(ALL_TARGETS);
  });
});

describe('parseArgs', () => {
  it('parses dry-run, all, base, and files', () => {
    expect(parseArgs(['--dry-run', '--all', '--base', 'origin/main', '--files', 'src/a.ts, docs/b.md']))
      .toEqual({ dryRun: true, all: true, baseRef: 'origin/main', files: ['src/a.ts', 'docs/b.md'] });
  });

  it.each([
    [['--base'], '--base requires'],
    [['--files'], '--files requires'],
    [['--unknown'], 'unknown argument'],
  ])('rejects invalid args %j', (argv, message) => {
    expect(() => parseArgs(argv)).toThrow(message);
  });
});

describe('collectChangedPaths', () => {
  it('merges tracked diff and untracked files, dedupes and sorts', () => {
    const runGit = vi.fn((args: string[]) => {
      if (args[0] === 'ls-files') return 'src/new.ts\nREADME.md\n';
      return 'src/a.ts\nREADME.md\n';
    });
    expect(collectChangedPaths({ runGit })).toEqual(['README.md', 'src/a.ts', 'src/new.ts']);
    expect(runGit).toHaveBeenCalledWith(['diff', '--name-only', 'HEAD']);
  });

  it('uses the configured base ref for branch diffs', () => {
    const runGit = vi.fn(() => '');
    collectChangedPaths({ baseRef: 'origin/main', runGit });
    expect(runGit).toHaveBeenCalledWith(['diff', '--name-only', 'origin/main']);
  });
});

describe('runSelection', () => {
  it('runs selected targets sequentially in order', () => {
    const runner = vi.fn((_target: string) => 0);
    const logs: string[] = [];
    const selection = selectGates(['src/core/a.ts']);
    expect(runSelection(selection, { runTarget: runner, log: (l) => logs.push(l) })).toBe(0);
    expect(runner.mock.calls.map((c) => c[0])).toEqual(ALL_TARGETS);
    expect(logs.at(-1)).toContain('make e2e-firefox');
  });

  it('stops at the first failing target and returns its code', () => {
    const runner = vi.fn((target: string) => (target === 'site' ? 2 : 0));
    const errors: string[] = [];
    const logs: string[] = [];
    const code = runSelection(selectGates(['docs/a.md']), {
      runTarget: runner,
      log: (l) => logs.push(l),
      error: (l) => errors.push(l),
    });
    expect(code).toBe(2);
    expect(runner.mock.calls.map((c) => c[0])).toEqual(['check', 'site']);
    expect(errors.join('\n')).toContain('make site exited with 2');
    expect(logs.join('\n')).not.toContain('make e2e');
  });

  it('dry-run prints selected commands and reasons without executing anything', () => {
    const runner = vi.fn(() => 0);
    const logs: string[] = [];
    const code = runSelection(selectGates(['src/core/a.ts']), {
      dryRun: true,
      runTarget: runner,
      log: (l) => logs.push(l),
    });
    expect(code).toBe(0);
    expect(runner).not.toHaveBeenCalled();
    for (const target of ALL_TARGETS) {
      expect(logs.some((l) => l.includes(`[dry-run] make ${target}`))).toBe(true);
    }
  });

  it('reports no changes without executing anything', () => {
    const runner = vi.fn(() => 0);
    const logs: string[] = [];
    expect(runSelection(selectGates([]), { runTarget: runner, log: (l) => logs.push(l) })).toBe(0);
    expect(runner).not.toHaveBeenCalled();
    expect(logs[0]).toContain('No changed files');
  });

  it('--all selects every gate', () => {
    expect(allGateSelection().targets).toEqual(ALL_TARGETS);
  });
});
