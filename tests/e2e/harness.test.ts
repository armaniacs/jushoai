import { describe, expect, it } from 'vitest';
import { error, type WebDriver } from 'selenium-webdriver';
import { panelElement } from './harness';

// Regression tests for the seam's host scan, reached through the public
// panelElement reader: a host captured by findElements can be destroyed
// before getShadowRoot runs (the undo chip auto-clears 60s after mount), and
// the scan must skip the destroyed host instead of throwing a false failure
// into every wait policy. No real browser: the driver, hosts, and shadow
// roots are minimal fakes; the real launch stays covered by the E2E suites.
describe('shadow seam host scan', () => {
  // @types/selenium-webdriver predates the runtime's DetachedShadowRootError
  // and NoSuchShadowRootError; the cast reaches the classes the error decoder
  // actually throws.
  const { DetachedShadowRootError, NoSuchShadowRootError } = error as typeof error & {
    DetachedShadowRootError: new (message?: string) => error.WebDriverError;
    NoSuchShadowRootError: new (message?: string) => error.WebDriverError;
  };

  const fakeDriver = (...hosts: unknown[]): WebDriver =>
    ({ findElements: () => Promise.resolve(hosts) }) as unknown as WebDriver;

  it('skips a host destroyed between findElements and getShadowRoot and reads the live one', async () => {
    const panel = { tag: 'panel' };
    const destroyed = {
      getShadowRoot: () => Promise.reject(new error.StaleElementReferenceError('stale')),
    };
    const live = { getShadowRoot: () => Promise.resolve({ findElements: () => Promise.resolve([panel]) }) };
    expect(await panelElement(fakeDriver(destroyed, live))).toBe(panel);
  });

  it('treats a detached shadow root like a destroyed host', async () => {
    const panel = { tag: 'panel' };
    const destroyed = {
      getShadowRoot: () => Promise.reject(new DetachedShadowRootError('detached shadow root')),
    };
    const live = { getShadowRoot: () => Promise.resolve({ findElements: () => Promise.resolve([panel]) }) };
    expect(await panelElement(fakeDriver(destroyed, live))).toBe(panel);
  });

  it('still fails on errors outside the destroyed-host family', async () => {
    const host = {
      getShadowRoot: () => Promise.reject(new NoSuchShadowRootError('no such shadow root')),
    };
    await expect(panelElement(fakeDriver(host))).rejects.toThrow(NoSuchShadowRootError);
  });
});
