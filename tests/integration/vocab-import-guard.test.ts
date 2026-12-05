// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The repo-root .oxlintrc.json forbids vocabulary modules (classify-vocab-*.ts
// and dispatch-kit.ts) from importing classify-rules. These tests run that
// shipped config against a scratch tree, so a schema typo or an oxlint upgrade
// that drops the rule fails here instead of silently unguarding make lint.
const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url));
const OXLINT = join(REPO_ROOT, 'node_modules', '.bin', 'oxlint');
const CONFIG = join(REPO_ROOT, '.oxlintrc.json');

const RULES_FILE = 'export const classifyField = () => null;\n';
const RULES_IMPORT = 'import { classifyField } from "./classify-rules";\nexport const probe = classifyField;\n';
const CROSS_VOCAB = 'import { BIRTH_CTX } from "./classify-vocab-birth";\nexport const probe = BIRTH_CTX;\n';

let tmp: string;
afterEach(async () => {
  if (tmp) await rm(tmp, { recursive: true, force: true });
});

async function makeTree(files: Record<string, string>): Promise<string> {
  tmp = await mkdtemp(join(tmpdir(), 'vocab-guard-'));
  const core = join(tmp, 'src', 'core');
  await mkdir(core, { recursive: true });
  await writeFile(join(tmp, '.oxlintrc.json'), await readFile(CONFIG, 'utf8'));
  await writeFile(join(core, 'classify-rules.ts'), RULES_FILE);
  await writeFile(join(core, 'classify-vocab-birth.ts'), 'export const BIRTH_CTX = {};\n');
  for (const [name, body] of Object.entries(files)) {
    await writeFile(join(core, name), body);
  }
  return tmp;
}

// oxlint picks its output format from the environment (github annotations under
// GITHUB_ACTIONS, an agent-specific format under agent env vars) and github drops
// the help appendix carrying the config's custom message, so pin default here.
const lint = (cwd: string) =>
  spawnSync(OXLINT, ['--format=default', '--deny-warnings'], { cwd, encoding: 'utf8', timeout: 60_000 });

const output = (res: ReturnType<typeof lint>): string => res.stdout + res.stderr;

describe('vocab layer import guard', () => {
  it('fails a vocabulary module importing classify-rules and names the file', async () => {
    const root = await makeTree({ 'classify-vocab-bad.ts': RULES_IMPORT });
    const res = lint(root);
    expect(res.status, output(res)).toBe(1);
    expect(output(res)).toContain('classify-vocab-bad.ts');
    expect(output(res)).toContain('no-restricted-imports');
    expect(output(res)).toContain('must not import classify-rules');
  });

  it('fails dispatch-kit too (the kit sits on the same leaf of the DAG)', async () => {
    const root = await makeTree({ 'dispatch-kit.ts': RULES_IMPORT });
    const res = lint(root);
    expect(res.status, output(res)).toBe(1);
    expect(output(res)).toContain('dispatch-kit.ts');
  });

  it('fails a real vocab module copied from the repo once a rules import is appended', async () => {
    // Pins the override glob to a real filename: if a vocab module is renamed
    // out of src/core/classify-vocab-*.ts, the glob silently stops matching
    // it, so the shipped module is copied verbatim and the forbidden import is
    // appended to keep the rename failing loudly here.
    const source = await readFile(join(REPO_ROOT, 'src', 'core', 'classify-vocab-office.ts'), 'utf8');
    const root = await makeTree({ 'classify-vocab-office.ts': source + RULES_IMPORT });
    const res = lint(root);
    expect(res.status, output(res)).toBe(1);
    expect(output(res)).toContain('classify-vocab-office.ts');
    expect(output(res)).toContain('no-restricted-imports');
  });

  it('keeps cross-vocabulary imports and non-vocab rules imports allowed', async () => {
    const root = await makeTree({
      'classify-vocab-office.ts': CROSS_VOCAB,
      'fill-one.ts': RULES_IMPORT,
    });
    const res = lint(root);
    expect(res.status, output(res)).toBe(0);
    expect(output(res)).not.toContain('no-restricted-imports');
  });

  it('passes the real tree under the shipped config', () => {
    const res = lint(REPO_ROOT);
    expect(res.status, output(res)).toBe(0);
  });
});
