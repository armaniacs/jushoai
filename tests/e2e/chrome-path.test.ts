import { describe, expect, it, vi } from 'vitest';
import { resolveChromeBrowserPath } from './chrome-path';

// Pure unit tests for the Chrome launch-binary precedence. No browser or real
// filesystem: path existence is injected as a predicate.
describe('resolveChromeBrowserPath', () => {
  const candidates = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
  ];

  it('prefers an explicit CHROME_BIN even when an installed candidate exists', () => {
    const pathExists = vi.fn(() => true);
    expect(resolveChromeBrowserPath({
      chromeBin: '/custom/chrome',
      candidates,
      seleniumManagerBrowserPath: '/cache/chrome',
      pathExists,
    })).toBe('/custom/chrome');
    expect(pathExists).not.toHaveBeenCalled();
  });

  it('uses the first installed candidate when CHROME_BIN is unset', () => {
    expect(resolveChromeBrowserPath({
      candidates,
      seleniumManagerBrowserPath: '/cache/chrome',
      pathExists: (p) => p === candidates[1],
    })).toBe(candidates[1]);
  });

  it('falls back to the Selenium Manager cached browser when no installed Chrome exists', () => {
    expect(resolveChromeBrowserPath({
      candidates,
      seleniumManagerBrowserPath: '/cache/chrome/mac-arm64/159/Google Chrome for Testing',
      pathExists: () => false,
    })).toBe('/cache/chrome/mac-arm64/159/Google Chrome for Testing');
  });

  it('treats an empty Selenium Manager browser path as unresolved', () => {
    expect(resolveChromeBrowserPath({
      candidates,
      seleniumManagerBrowserPath: '',
      pathExists: () => false,
    })).toBeNull();
  });

  it('returns null when no path can be resolved', () => {
    expect(resolveChromeBrowserPath({
      candidates,
      seleniumManagerBrowserPath: null,
      pathExists: () => false,
    })).toBeNull();
  });
});
