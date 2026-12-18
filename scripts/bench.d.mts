export interface Stats {
  samples: number[];
  median: number;
  min: number;
  max: number;
}

export interface WorkloadResult extends Stats {
  name: string;
  description: string;
  command: string[];
}

export interface BenchmarkEnvironment {
  nodeVersion: string;
  platform: string;
  arch: string;
  cpuCount: number;
  gitSha: string | null;
}

export interface BenchmarkResult {
  createdAt: string;
  environment: BenchmarkEnvironment;
  runs: number;
  warmup: number;
  workloads: WorkloadResult[];
}

export interface ComparisonRow {
  name: string;
  previousMedian: number | null;
  currentMedian: number | null;
  deltaMs: number | null;
  deltaPct: number | null;
}

export interface BenchArgs {
  runs: number;
  warmup: number;
  out: string | null;
  compare: string | null;
  only: string[] | null;
  help: boolean;
}

export const WORKLOADS: Array<{ name: string; description: string; command: string[] }>;
export function parseArgs(argv: string[], knownWorkloads?: string[]): BenchArgs;
export function computeStats(samples: number[]): Stats;
export function runWorkloads(opts: {
  workloads?: Array<{ name: string; description: string; command: string[] }>;
  runs?: number;
  warmup?: number;
  execute: (workload: { name: string; description: string; command: string[] }) => number;
}): WorkloadResult[];
export function measureCommand(
  workload: { name: string; command: string[] },
  opts?: { spawn?: unknown; cwd?: string; env?: NodeJS.ProcessEnv },
): number;
export function gitHeadSha(opts?: { cwd?: string; spawn?: unknown }): string | null;
export function collectEnvInfo(opts?: {
  nodeVersion?: string;
  platformName?: string;
  archName?: string;
  cpuCount?: number;
  gitSha?: string | null;
}): BenchmarkEnvironment;
export function diffBenchmarks(previous: { workloads: WorkloadResult[] }, current: { workloads: WorkloadResult[] }): ComparisonRow[];
export function formatSummary(result: BenchmarkResult, comparison?: ComparisonRow[] | null): string;
