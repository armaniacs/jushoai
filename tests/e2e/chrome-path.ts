// Pure Chrome launch-binary selection for the Chrome E2E preflight. Keep the
// environment and filesystem out of the decision so the precedence is unit
// testable without launching a browser: explicit CHROME_BIN -> installed
// candidate paths -> the browserPath Selenium Manager resolved into its cache.
export interface ChromeBrowserPathInput {
  chromeBin?: string;
  candidates: readonly string[];
  seleniumManagerBrowserPath?: string | null;
  pathExists: (path: string) => boolean;
}

export function resolveChromeBrowserPath(input: ChromeBrowserPathInput): string | null {
  if (input.chromeBin) return input.chromeBin;
  const installed = input.candidates.find((candidate) => input.pathExists(candidate));
  if (installed) return installed;
  return input.seleniumManagerBrowserPath || null;
}
