import { cp, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GUIDE_SLUGS } from '../../site/lib/site.ts';

export const SITE_DIR = fileURLToPath(new URL('../../site', import.meta.url));

const FIXTURE_ASSETS = [
  'site.css', 'logo.png', 'favicon-32.png', 'apple-touch-icon.png',
  'copy.js', 'facade.js', 'demo.mp4', 'demo.gif',
] as const;

// Minimal stand-in for site/ used by build/check tests: real i18n strings, empty
// placeholder assets instead of copying the 1.6MB demo.gif on every build.
export async function writeFixtureSite(dir: string): Promise<void> {
  await cp(join(SITE_DIR, 'i18n'), join(dir, 'i18n'), { recursive: true });
  await mkdir(join(dir, 'assets'), { recursive: true });
  for (const name of FIXTURE_ASSETS) await writeFile(join(dir, 'assets', name), '');
}

export async function writeFixtureContent(dir: string, lang: 'ja' | 'en', slugs: readonly string[] = GUIDE_SLUGS) {
  await mkdir(join(dir, lang), { recursive: true });
  let order = 1;
  for (const slug of slugs) {
    await writeFile(
      join(dir, lang, `${slug}.md`),
      `---\ntitle: ${slug} ${lang}\ndescription: description ${slug}\norder: ${order++}\n---\n# ${slug} ${lang}\n\n## A\n\n\`\`\`bash\nmake build\n\`\`\`\n\n## B\n\n[home](/)\n`,
    );
  }
}
