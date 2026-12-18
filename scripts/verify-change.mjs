// Pick the final verification gates for a change set and run them in order.
// The selection is pure over changed paths; I/O (git, make, logging) stays at
// the CLI edge so the rules are unit testable without spawning anything.
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const ALL_TARGETS = ['check', 'site', 'e2e-chrome', 'e2e-firefox'];

const normalizePath = (file) => file.replace(/\\/g, '/').replace(/^\.\//, '');
const isFullGatePath = (file) =>
  /^(?:src\/|tests\/e2e\/)/.test(file) || file === 'Makefile' || /^package(?:-lock)?\.json$/.test(file);
const isSiteGatePath = (file) => /^(?:site\/|docs\/)/.test(file);

export function selectGates(changedPaths) {
  const files = [...new Set(changedPaths.map(normalizePath).filter(Boolean))].sort();
  if (files.length === 0) return { targets: [], reasons: {} };

  const fullFiles = files.filter(isFullGatePath);
  const siteFiles = files.filter(isSiteGatePath);

  if (fullFiles.length > 0) {
    const sample = fullFiles.slice(0, 3).join(', ');
    const more = fullFiles.length > 3 ? ` (+${fullFiles.length - 3} more)` : '';
    const reason = `core/E2E/build inputs changed: ${sample}${more}`;
    return {
      targets: [...ALL_TARGETS],
      reasons: Object.fromEntries(ALL_TARGETS.map((t) => [t, reason])),
    };
  }

  if (siteFiles.length > 0) {
    const reason = `site/docs inputs changed: ${siteFiles.slice(0, 3).join(', ')}`;
    const targets = ['check', 'site'];
    return { targets, reasons: Object.fromEntries(targets.map((t) => [t, reason])) };
  }

  const targets = ['check'];
  return {
    targets,
    reasons: { check: `changed files require at least make check: ${files.slice(0, 3).join(', ')}` },
  };
}

export function allGateSelection() {
  return {
    targets: [...ALL_TARGETS],
    reasons: Object.fromEntries(ALL_TARGETS.map((t) => [t, '--all specified'])),
  };
}

export function parseArgs(argv) {
  const out = { dryRun: false, all: false, baseRef: null, files: null };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--dry-run') out.dryRun = true;
    else if (arg === '--all') out.all = true;
    else if (arg === '--base') {
      const value = argv[++i];
      if (!value) throw new Error('--base requires a git ref');
      out.baseRef = value;
    } else if (arg === '--files') {
      const value = argv[++i];
      if (!value) throw new Error('--files requires a comma-separated path list');
      out.files = value.split(',').map((p) => p.trim()).filter(Boolean);
    } else {
      throw new Error(`unknown argument: ${arg}`);
    }
  }
  return out;
}

const gitLines = (runGit, args) =>
  runGit(args).split('\n').map((line) => line.trim()).filter(Boolean);

export function collectChangedPaths({ baseRef = null, runGit } = {}) {
  const git = runGit ?? ((args) => {
    const res = spawnSync('git', args, { encoding: 'utf8' });
    if (res.error) throw res.error;
    if (res.status !== 0) {
      throw new Error(`git ${args.join(' ')} failed: ${(res.stderr ?? '').trim()}`);
    }
    return res.stdout ?? '';
  });
  const trackedArgs = baseRef
    ? ['diff', '--name-only', String(baseRef)]
    : ['diff', '--name-only', 'HEAD'];
  // Also include untracked files not already in git diff; otherwise new source
  // files created just before the gate would silently select no E2E gates.
  const changed = new Set([
    ...gitLines(git, trackedArgs),
    ...gitLines(git, ['ls-files', '--others', '--exclude-standard']),
  ]);
  return [...changed].map(normalizePath).filter(Boolean).sort();
}

export function runSelection(selection, {
  dryRun = false,
  runTarget = (target) => {
    const res = spawnSync('make', [target], { stdio: 'inherit', env: process.env });
    return res.status ?? 1;
  },
  log = (line) => console.log(line),
  error = (line) => console.error(line),
} = {}) {
  if (selection.targets.length === 0) {
    log('No changed files found; no verification gates selected.');
    return 0;
  }
  if (dryRun) {
    for (const target of selection.targets) {
      log(`[dry-run] make ${target} — ${selection.reasons[target] ?? ''}`);
    }
    return 0;
  }
  for (const target of selection.targets) {
    log(`[verify] make ${target} — ${selection.reasons[target] ?? ''}`);
    const code = runTarget(target);
    if (code !== 0) {
      error(`Verification gate failed: make ${target} exited with ${code}. Fix the failure before completing.`);
      return code || 1;
    }
  }
  log(`Verification gates passed: ${selection.targets.map((t) => `make ${t}`).join(', ')}`);
  return 0;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const changed = args.files ?? collectChangedPaths({ baseRef: args.baseRef });
  const selection = args.all ? allGateSelection() : selectGates(changed);
  return runSelection(selection, { dryRun: args.dryRun });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then((code) => {
    process.exitCode = code;
  }, (err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  });
}
