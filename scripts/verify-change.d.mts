export type VerifyTarget = 'check' | 'site' | 'e2e-chrome' | 'e2e-firefox';

export interface GateSelection {
  targets: VerifyTarget[];
  reasons: Record<string, string>;
}

export interface ParsedVerifyArgs {
  dryRun: boolean;
  all: boolean;
  baseRef: string | null;
  files: string[] | null;
}

export interface RunSelectionOptions {
  dryRun?: boolean;
  runTarget?: (target: string) => number;
  log?: (line: string) => void;
  error?: (line: string) => void;
}

export const ALL_TARGETS: VerifyTarget[];
export function selectGates(changedPaths: string[]): GateSelection;
export function allGateSelection(): GateSelection;
export function parseArgs(argv: string[]): ParsedVerifyArgs;
export function collectChangedPaths(opts?: {
  baseRef?: string | null;
  runGit?: (args: string[]) => string;
}): string[];
export function runSelection(selection: GateSelection, opts?: RunSelectionOptions): number;
