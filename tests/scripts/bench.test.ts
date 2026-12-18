import { describe, expect, it, vi } from 'vitest';
import {
  WORKLOADS, collectEnvInfo, computeStats, diffBenchmarks, formatSummary, parseArgs, runWorkloads,
} from '../../scripts/bench.mjs';

describe('computeStats', () => {
  it('computes median/min/max for an odd number of samples without mutating input', () => {
    const input = [300, 100, 200];
    expect(computeStats(input)).toEqual({
      samples: [300, 100, 200],
      median: 200,
      min: 100,
      max: 300,
    });
    expect(input).toEqual([300, 100, 200]);
  });

  it('averages the two middle values for an even number of samples', () => {
    expect(computeStats([10, 30, 20, 40])).toMatchObject({ median: 25, min: 10, max: 40 });
  });

  it('handles equal and single samples', () => {
    expect(computeStats([5, 5, 5])).toMatchObject({ median: 5, min: 5, max: 5 });
    expect(computeStats([7])).toMatchObject({ median: 7, min: 7, max: 7 });
  });

  it('throws on empty or invalid samples', () => {
    expect(() => computeStats([])).toThrow('at least one sample');
    expect(() => computeStats([1, Number.NaN])).toThrow('non-negative finite');
    expect(() => computeStats([1, -2])).toThrow('non-negative finite');
  });
});

describe('parseArgs', () => {
  it('uses defaults', () => {
    expect(parseArgs([])).toEqual({
      runs: 3, warmup: 1, out: null, compare: null, only: null, help: false,
    });
  });

  it('parses all options', () => {
    expect(parseArgs(['--runs', '5', '--warmup', '2', '--only', 'tests, build', '--out', 'a.json', '--compare', 'b.json']))
      .toEqual({
        runs: 5, warmup: 2, out: 'a.json', compare: 'b.json', only: ['tests', 'build'], help: false,
      });
  });

  it.each([
    [['--runs', '0'], '--runs must be'],
    [['--runs', 'abc'], '--runs requires'],
    [['--runs', '-1'], '--runs requires'],
    [['--warmup', '-1'], '--warmup requires'],
    [['--only', 'unknown'], '--only must list'],
    [['--only', ''], '--only requires'],
    [['--out'], '--out requires'],
    [['--compare'], '--compare requires'],
    [['--wat'], 'unknown argument'],
  ])('rejects invalid arguments %j', (argv, message) => {
    expect(() => parseArgs(argv)).toThrow(message);
  });
});

describe('runWorkloads', () => {
  it('runs warmup first then measures the configured samples per workload', () => {
    const calls: string[] = [];
    let tick = 0;
    const execute = vi.fn((w: { name: string }) => {
      calls.push(w.name);
      tick += 10;
      return tick;
    });
    const result = runWorkloads({
      workloads: [
        { name: 'a', description: 'A', command: ['a'] },
        { name: 'b', description: 'B', command: ['b'] },
      ],
      runs: 2,
      warmup: 1,
      execute,
    });
    expect(calls).toEqual(['a', 'a', 'a', 'b', 'b', 'b']);
    expect(result.map((r) => r.name)).toEqual(['a', 'b']);
    expect(result[0]).toMatchObject({ samples: [20, 30], median: 25, min: 20, max: 30 });
    expect(result[1]).toMatchObject({ samples: [50, 60], median: 55, min: 50, max: 60 });
  });

  it('does not run warmup when warmup is 0', () => {
    const execute = vi.fn(() => 1);
    runWorkloads({ workloads: [WORKLOADS[0]!], runs: 2, warmup: 0, execute });
    expect(execute).toHaveBeenCalledTimes(2);
  });

  it('rejects invalid runs/warmup/execute and propagates execution failures', () => {
    expect(() => runWorkloads({ runs: 0, execute: () => 1 })).toThrow('runs must be');
    expect(() => runWorkloads({ warmup: -1, execute: () => 1 })).toThrow('warmup must be');
    expect(() => runWorkloads({ execute: null as unknown as () => number })).toThrow('execute function');
    expect(() => runWorkloads({
      runs: 1,
      warmup: 0,
      execute: () => { throw new Error('boom'); },
    })).toThrow('boom');
    expect(() => runWorkloads({ runs: 1, warmup: 0, execute: () => Number.NaN })).toThrow('invalid duration');
  });
});

describe('diffBenchmarks and summary', () => {
  const prev = {
    workloads: [
      { name: 'tests', description: 't', command: ['x'], samples: [100], median: 100, min: 100, max: 100 },
      { name: 'old', description: 'o', command: ['x'], samples: [50], median: 50, min: 50, max: 50 },
    ],
  };
  const curr = {
    workloads: [
      { name: 'tests', description: 't', command: ['x'], samples: [80], median: 80, min: 80, max: 80 },
      { name: 'build', description: 'b', command: ['x'], samples: [40], median: 40, min: 40, max: 40 },
    ],
  };

  it('computes ms and percent deltas plus added/removed workloads', () => {
    expect(diffBenchmarks(prev, curr)).toEqual([
      { name: 'tests', previousMedian: 100, currentMedian: 80, deltaMs: -20, deltaPct: -20 },
      { name: 'build', previousMedian: null, currentMedian: 40, deltaMs: null, deltaPct: null },
      { name: 'old', previousMedian: 50, currentMedian: null, deltaMs: null, deltaPct: null },
    ]);
  });

  it('throws when comparison inputs lack workloads', () => {
    expect(() => diffBenchmarks(null as never, curr)).toThrow('previous benchmark');
    expect(() => diffBenchmarks(prev, {} as never)).toThrow('current benchmark');
  });

  it('returns a null percent when the previous median is 0', () => {
    const prevZero = {
      workloads: [
        { name: 'tests', description: 't', command: ['x'], samples: [0], median: 0, min: 0, max: 0 },
      ],
    };
    const currFast = {
      workloads: [
        { name: 'tests', description: 't', command: ['x'], samples: [40], median: 40, min: 40, max: 40 },
      ],
    };
    expect(diffBenchmarks(prevZero, currFast)).toEqual([
      { name: 'tests', previousMedian: 0, currentMedian: 40, deltaMs: 40, deltaPct: null },
    ]);
  });

  it('formats a summary with environment, samples and comparison', () => {
    const result = {
      createdAt: '2026-12-19T00:00:00.000Z',
      environment: { nodeVersion: 'v26.15.1', platform: 'darwin', arch: 'arm64', cpuCount: 8, gitSha: 'abc' },
      runs: 1,
      warmup: 1,
      workloads: curr.workloads,
    };
    const text = formatSummary(result, diffBenchmarks(prev, result));
    expect(text).toContain('Node v26.15.1 / darwin-arm64 / 8 CPUs / git abc');
    expect(text).toContain('- tests: median 80.0ms (min 80.0ms, max 80.0ms) samples=[80.0]');
    expect(text).toContain('- tests: 100.0ms -> 80.0ms (-20.0ms, -20.0%)');
    expect(text).toContain('- build: added (current 40.0ms)');
    expect(text).toContain('- old: removed (previous 50.0ms)');
  });

  it('shows the real delta with an n/a percent for a previous median of 0', () => {
    const envelope = (
      workloads: Array<{
        name: string;
        description: string;
        command: string[];
        samples: number[];
        median: number;
        min: number;
        max: number;
      }>,
    ) => ({
      createdAt: '2026-12-19T00:00:00.000Z',
      environment: { nodeVersion: 'v26.15.1', platform: 'darwin', arch: 'arm64', cpuCount: 8, gitSha: 'abc' },
      runs: 1,
      warmup: 1,
      workloads,
    });
    const result = envelope([
      { name: 'tests', description: 't', command: ['x'], samples: [40], median: 40, min: 40, max: 40 },
    ]);
    const prevZero = {
      workloads: [
        { name: 'tests', description: 't', command: ['x'], samples: [0], median: 0, min: 0, max: 0 },
      ],
    };
    const text = formatSummary(result, diffBenchmarks(prevZero, result));
    expect(text).toContain('- tests: 0.0ms -> 40.0ms (+40.0ms, n/a)');
    expect(text).not.toContain('removed');
  });

  it('does not crash on an out-of-ledger row with two medians and a null delta', () => {
    const result = {
      createdAt: '2026-12-19T00:00:00.000Z',
      environment: { nodeVersion: 'v26.15.1', platform: 'darwin', arch: 'arm64', cpuCount: 8, gitSha: 'abc' },
      runs: 1,
      warmup: 1,
      workloads: [
        { name: 'tests', description: 't', command: ['x'], samples: [80], median: 80, min: 80, max: 80 },
      ],
    };
    const text = formatSummary(result, [
      { name: 'tests', previousMedian: 100, currentMedian: 80, deltaMs: null, deltaPct: null },
    ]);
    expect(text).toContain('- tests: 100.0ms -> 80.0ms (n/a)');
  });
});

describe('collectEnvInfo', () => {
  it('uses injected values and survives a missing git sha', () => {
    expect(collectEnvInfo({
      nodeVersion: 'v1', platformName: 'linux', archName: 'x64', cpuCount: 4, gitSha: null,
    })).toEqual({ nodeVersion: 'v1', platform: 'linux', arch: 'x64', cpuCount: 4, gitSha: null });
  });
});
