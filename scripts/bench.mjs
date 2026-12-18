// Reproducible local micro-benchmark for the fixed test/build workloads.
// IO is confined to the CLI edge; stats, argument parsing, workload looping
// and comparison are pure functions covered by tests/scripts/bench.test.ts.
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { arch, cpus, platform } from 'node:os';
import { dirname, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const WORKLOADS = [
  {
    name: 'tests',
    description: 'full Vitest suite',
    command: [process.execPath, 'node_modules/vitest/vitest.mjs', 'run'],
  },
  {
    name: 'build',
    description: 'Chrome + Firefox WXT build',
    command: [process.execPath, 'scripts/build-both.mjs'],
  },
];

const WORKLOAD_NAMES = WORKLOADS.map((w) => w.name);
const DEFAULT_RUNS = 3;
const DEFAULT_WARMUP = 1;

export function parseArgs(argv, knownWorkloads = WORKLOAD_NAMES) {
  const out = {
    runs: DEFAULT_RUNS,
    warmup: DEFAULT_WARMUP,
    out: null,
    compare: null,
    only: null,
    help: false,
  };
  const parseInteger = (name, value, min) => {
    if (value === undefined || !/^\d+$/.test(value)) {
      throw new Error(`${name} requires an integer >= ${min}`);
    }
    const n = Number(value);
    if (!Number.isSafeInteger(n) || n < min) throw new Error(`${name} must be an integer >= ${min}`);
    return n;
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') out.help = true;
    else if (arg === '--runs') out.runs = parseInteger('--runs', argv[++i], 1);
    else if (arg === '--warmup') out.warmup = parseInteger('--warmup', argv[++i], 0);
    else if (arg === '--out') {
      const value = argv[++i];
      if (!value) throw new Error('--out requires a file path');
      out.out = value;
    } else if (arg === '--compare') {
      const value = argv[++i];
      if (!value) throw new Error('--compare requires a JSON result path');
      out.compare = value;
    } else if (arg === '--only') {
      const value = argv[++i];
      if (!value) throw new Error('--only requires a comma-separated workload list');
      const names = value.split(',').map((s) => s.trim()).filter(Boolean);
      const unknown = names.filter((n) => !knownWorkloads.includes(n));
      if (names.length === 0 || unknown.length > 0) {
        throw new Error(`--only must list known workloads (${knownWorkloads.join(', ')}); got ${value}`);
      }
      out.only = names;
    } else {
      throw new Error(`unknown argument: ${arg}`);
    }
  }
  return out;
}

export function computeStats(samples) {
  if (!Array.isArray(samples) || samples.length === 0) {
    throw new Error('computeStats requires at least one sample');
  }
  if (!samples.every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0)) {
    throw new Error('computeStats samples must be non-negative finite numbers');
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
  return {
    samples: [...samples],
    median,
    min: sorted[0],
    max: sorted.at(-1),
  };
}

export function runWorkloads({ workloads = WORKLOADS, runs = DEFAULT_RUNS, warmup = DEFAULT_WARMUP, execute }) {
  if (!Number.isSafeInteger(runs) || runs < 1) throw new Error('runs must be an integer >= 1');
  if (!Number.isSafeInteger(warmup) || warmup < 0) throw new Error('warmup must be an integer >= 0');
  if (typeof execute !== 'function') throw new Error('execute function is required');
  const results = [];
  for (const workload of workloads) {
    // Exclude the warmup pass so Vite/transform/module caches do not skew the
    // first measured sample.
    for (let i = 0; i < warmup; i++) execute(workload);
    const samples = [];
    for (let i = 0; i < runs; i++) {
      const ms = execute(workload);
      if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) {
        throw new Error(`workload ${workload.name} returned invalid duration: ${String(ms)}`);
      }
      samples.push(ms);
    }
    results.push({
      name: workload.name,
      description: workload.description,
      command: workload.command,
      ...computeStats(samples),
    });
  }
  return results;
}

export function measureCommand(workload, { spawn = spawnSync, cwd = process.cwd(), env = process.env } = {}) {
  const [command, ...args] = workload.command;
  const started = performance.now();
  const res = spawn(command, args, { cwd, env, stdio: 'ignore' });
  const elapsed = performance.now() - started;
  if (res.error) throw res.error;
  if (res.status !== 0) {
    throw new Error(`workload ${workload.name} failed with exit code ${res.status ?? 'unknown'}`);
  }
  return elapsed;
}

export function gitHeadSha({ cwd = process.cwd(), spawn = spawnSync } = {}) {
  try {
    const res = spawn('git', ['rev-parse', 'HEAD'], { cwd, encoding: 'utf8' });
    return res.status === 0 && typeof res.stdout === 'string' && res.stdout.trim()
      ? res.stdout.trim()
      : null;
  } catch {
    return null;
  }
}

export function collectEnvInfo({
  nodeVersion = process.version,
  platformName = platform(),
  archName = arch(),
  cpuCount = cpus().length,
  gitSha = gitHeadSha(),
} = {}) {
  return { nodeVersion, platform: platformName, arch: archName, cpuCount, gitSha };
}

export function diffBenchmarks(previous, current) {
  if (!previous || !Array.isArray(previous.workloads)) {
    throw new Error('previous benchmark JSON must contain a workloads array');
  }
  if (!current || !Array.isArray(current.workloads)) {
    throw new Error('current benchmark result must contain a workloads array');
  }
  const prevByName = new Map(previous.workloads.map((w) => [w.name, w]));
  const currByName = new Map(current.workloads.map((w) => [w.name, w]));
  const names = [...new Set([...current.workloads.map((w) => w.name), ...previous.workloads.map((w) => w.name)])];
  return names.map((name) => {
    const prev = prevByName.get(name);
    const curr = currByName.get(name);
    if (!prev) {
      return { name, previousMedian: null, currentMedian: curr.median, deltaMs: null, deltaPct: null };
    }
    if (!curr) {
      return { name, previousMedian: prev.median, currentMedian: null, deltaMs: null, deltaPct: null };
    }
    const deltaMs = curr.median - prev.median;
    const deltaPct = prev.median === 0 ? null : (deltaMs / prev.median) * 100;
    return { name, previousMedian: prev.median, currentMedian: curr.median, deltaMs, deltaPct };
  });
}

function formatComparisonRow(c) {
  if (c.previousMedian === null) return `- ${c.name}: added (current ${c.currentMedian.toFixed(1)}ms)`;
  if (c.currentMedian === null) return `- ${c.name}: removed (previous ${c.previousMedian.toFixed(1)}ms)`;
  if (c.deltaMs === null) return `- ${c.name}: ${c.previousMedian.toFixed(1)}ms -> ${c.currentMedian.toFixed(1)}ms (n/a)`;
  const sign = c.deltaMs >= 0 ? '+' : '';
  const pct = c.deltaPct === null ? 'n/a' : `${sign}${c.deltaPct.toFixed(1)}%`;
  return `- ${c.name}: ${c.previousMedian.toFixed(1)}ms -> ${c.currentMedian.toFixed(1)}ms (${sign}${c.deltaMs.toFixed(1)}ms, ${pct})`;
}

export function formatSummary(result, comparison = null) {
  const lines = [
    `Benchmark ${result.createdAt}`,
    `Node ${result.environment.nodeVersion} / ${result.environment.platform}-${result.environment.arch} / ${result.environment.cpuCount} CPUs / git ${result.environment.gitSha ?? 'unknown'}`,
    `runs=${result.runs} warmup=${result.warmup}`,
  ];
  for (const w of result.workloads) {
    lines.push(
      `- ${w.name}: median ${w.median.toFixed(1)}ms (min ${w.min.toFixed(1)}ms, max ${w.max.toFixed(1)}ms) samples=[${w.samples.map((n) => n.toFixed(1)).join(', ')}]`,
    );
  }
  if (comparison) {
    lines.push('Comparison (median vs previous):');
    lines.push(...comparison.map(formatComparisonRow));
  }
  return lines.join('\n');
}

function usage() {
  return [
    'usage: node scripts/bench.mjs [--runs N] [--warmup N] [--only tests,build] [--out file.json] [--compare prev.json]',
    '',
    'Workloads:',
    ...WORKLOADS.map((w) => `  ${w.name}: ${w.description}`),
  ].join('\n');
}

async function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) {
    console.log(usage());
    return 0;
  }
  const workloads = args.only
    ? args.only.map((name) => WORKLOADS.find((w) => w.name === name))
    : WORKLOADS;
  const env = collectEnvInfo();
  const createdAt = new Date().toISOString();
  const results = runWorkloads({
    workloads,
    runs: args.runs,
    warmup: args.warmup,
    execute: (workload) => measureCommand(workload),
  });
  const result = {
    createdAt,
    environment: env,
    runs: args.runs,
    warmup: args.warmup,
    workloads: results,
  };
  const stamp = createdAt.replace(/[:.]/g, '-');
  const outPath = args.out ? resolve(args.out) : resolve('tmp/bench', `${stamp}.json`);
  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(outPath, `${JSON.stringify(result, null, 2)}\n`);
  const previous = args.compare
    ? JSON.parse(await readFile(resolve(args.compare), 'utf8'))
    : null;
  console.log(formatSummary(result, previous ? diffBenchmarks(previous, result) : null));
  console.log(`Saved: ${relative(process.cwd(), outPath) || outPath}`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then((code) => {
    process.exitCode = code;
  }, (err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  });
}
