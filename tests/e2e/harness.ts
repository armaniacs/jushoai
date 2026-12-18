import { createServer, type Server } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { execFile, spawnSync } from 'node:child_process';
import { promisify } from 'node:util';
import type { AddressInfo } from 'node:net';
import { Builder, By, error, until, type WebDriver, type WebElement } from 'selenium-webdriver';
import firefox from 'selenium-webdriver/firefox.js';
import chrome from 'selenium-webdriver/chrome.js';
import { chromeLaunchArgs, type PrefersColorScheme } from './chrome-flags';
import { resolveChromeBrowserPath } from './chrome-path';
import {
  driverVersionFailureMessage, driverVersionStatus, parseMajorVersion,
  type DriverVersionCheck,
} from './driver-version';

const execFileAsync = promisify(execFile);

export const GECKO_ID = 'jushoai@armaniacs.github.io';
// Pinning the UUID makes moz-extension://<uuid>/options.html addressable from the test.
export const EXT_UUID = '7a3c1f5e-2b4d-4c6e-8f90-a1b2c3d4e5f6';
const ADDON_DIR = resolve('dist/firefox-mv3');

const FIREFOX_CANDIDATES = [
  '/Applications/Firefox.app/Contents/MacOS/firefox',
  '/Applications/Firefox Developer Edition.app/Contents/MacOS/firefox',
];

function firefoxBinary(): string | undefined {
  return process.env.FIREFOX_BIN ?? FIREFOX_CANDIDATES.find((p) => existsSync(p));
}

// Chrome override, the counterpart of FIREFOX_BIN: CHROME_BIN wins, then the
// known install locations (macOS first, then the Debian/Ubuntu paths the CI
// runners use). An undefined result leaves the binary to chromedriver's own
// lookup, exactly as before the preflight existed.
const CHROME_CANDIDATES = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/opt/google/chrome/chrome',
];

function chromeBinary(): string | undefined {
  return resolveChromeBrowserPath({
    chromeBin: process.env.CHROME_BIN,
    candidates: CHROME_CANDIDATES,
    pathExists: existsSync,
  }) ?? undefined;
}

// Repo-local Selenium Manager cache: pointing SE_CACHE_PATH here
// before any resolution runs keeps the stale ~/.cache/selenium fallback out of
// the picture — Selenium Manager can no longer silently serve an old cached
// chromedriver whose major does not match the installed Chrome. An explicitly
// set SE_CACHE_PATH wins, so a developer can still pin their own cache.
const SE_CACHE_DIR = resolve('tmp', 'selenium-cache');

const SESSION_RETRIES = 3;
const SESSION_RETRY_DELAY_MS = 2_000;
const sleep = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));

async function buildSession(scheme: PrefersColorScheme = 'light'): Promise<WebDriver> {
  const options = new firefox.Options();
  const bin = firefoxBinary();
  if (bin) options.setBinary(bin);
  if (process.env.HEADLESS === '1') options.addArguments('-headless');
  options.setPreference('extensions.webextensions.uuids', JSON.stringify({ [GECKO_ID]: EXT_UUID }));
  // Banner scenarios assert color-scheme tokens, so the run must not follow
  // the OS appearance: content-override pins what prefers-color-scheme
  // reports (1 = light — proven by the light-token assertions passing under
  // this pref; 0 = dark).
  options.setPreference(
    'layout.css.prefers-color-scheme.content-override',
    scheme === 'dark' ? 0 : 1,
  );
  // Chrome-context scripting (used to open moz-extension:// tabs) needs geckodriver's system-access flag.
  const service = new firefox.ServiceBuilder().addArguments('--allow-system-access');
  const driver = await new Builder().forBrowser('firefox').setFirefoxOptions(options)
    .setFirefoxService(service).build();
  await (driver as WebDriver & { installAddon(p: string, temporary: boolean): Promise<string> })
    .installAddon(ADDON_DIR, true);
  return driver;
}

export async function startDriver(scheme: PrefersColorScheme = 'light'): Promise<WebDriver> {
  if (!existsSync(ADDON_DIR)) throw new Error('dist/firefox-mv3 is missing: run `make build-firefox` first');
  // Firefox occasionally exits with status 0 right after geckodriver launches it
  // (seen in make e2e-firefox as "unexpectedly closed with status 0"), then a
  // working instance starts seconds later; retry this error class a bounded
  // number of times and let every other failure surface immediately.
  let lastError: unknown;
  for (let attempt = 1; attempt <= SESSION_RETRIES; attempt++) {
    try {
      return await buildSession(scheme);
    } catch (err) {
      lastError = err;
      if (attempt === SESSION_RETRIES || !`${err}`.includes('unexpectedly closed')) throw err;
      await sleep(SESSION_RETRY_DELAY_MS);
    }
  }
  throw lastError;
}

export interface PageServer { origin: string; close(): Promise<void> }

// Serves the repo's samples/ and tests/e2e/pages/ over http: content scripts need a real http(s) origin.
export async function startPageServer(): Promise<PageServer> {
  const roots = [resolve('samples'), resolve('tests/e2e/pages')];
  const types: Record<string, string> = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
  };
  const server: Server = createServer((req, res) => {
    try {
      const name = decodeURIComponent((req.url ?? '/').split('?')[0]!.slice(1));
      const file = roots
        .map((r) => ({ root: r, path: resolve(r, name) }))
        .find((c) => c.path.startsWith(c.root + sep) && existsSync(c.path) && statSync(c.path).isFile());
      if (!file) {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, { 'content-type': types[extname(file.path)] ?? 'application/octet-stream' })
        .end(readFileSync(file.path));
    } catch {
      res.writeHead(500).end();
    }
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const { port } = server.address() as AddressInfo;
  return {
    origin: `http://127.0.0.1:${port}`,
    close: () => new Promise((ok) => server.close(() => ok())),
  };
}

export const OPTIONS_URL = `moz-extension://${EXT_UUID}/options.html`;

export const PROFILE_DATA = {
  profiles: [{
    id: 'p1', label: 'メイン', lastName: '山田', firstName: '太郎',
    lastNameKana: 'ヤマダ', firstNameKana: 'タロウ', lastNameRomaji: '', firstNameRomaji: '',
    gender: '', birthday: '', school: '', department: '', schoolGrade: '', juku: '', email: 'taro@example.com', tel: '09012345678',
  }],
  addresses: [{
    id: 'a1', label: '自宅', profileId: '', zip: '1000001', prefecture: '東京都',
    city: '千代田区', street: '千代田1-1', building: '', country: '',
    address1: '', address2: '', address3: '', address4: '', postalCode: '',
  }],
};

type ContextDriver = WebDriver & { setContext(c: unknown): Promise<void> };
const setContext = (d: WebDriver, c: unknown) => (d as ContextDriver).setContext(c);

// WebDriver refuses to navigate to moz-extension:// URLs, so the tab is opened from the chrome context.
// Callers get a dedicated tab; closeExtensionPage() returns to the original one.
export async function openExtensionPage(driver: WebDriver, url: string): Promise<void> {
  const before = await driver.getAllWindowHandles();
  await setContext(driver, firefox.Context.CHROME);
  try {
    await driver.executeScript(
      `const w = Services.wm.getMostRecentWindow('navigator:browser');
       w.gBrowser.selectedTab = w.gBrowser.addTab(arguments[0], { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });`,
      url,
    );
  } finally {
    await setContext(driver, firefox.Context.CONTENT);
  }
  let handle: string | undefined;
  await driver.wait(async () => {
    handle = (await driver.getAllWindowHandles()).find((h) => !before.includes(h));
    return handle !== undefined;
  }, 15_000, 'extension tab did not open');
  await driver.switchTo().window(handle!);
  await driver.wait(
    async () => (await driver.executeScript('return document.readyState')) === 'complete'
      && String(await driver.getCurrentUrl()).startsWith('moz-extension://'),
    15_000, 'extension page did not load',
  );
}

export async function closeExtensionPage(driver: WebDriver, home: string): Promise<void> {
  await driver.close();
  await driver.switchTo().window(home);
}

export async function seedProfile(driver: WebDriver): Promise<void> {
  const home = await driver.getWindowHandle();
  await openExtensionPage(driver, OPTIONS_URL);
  await driver.executeAsyncScript(
    `const done = arguments[arguments.length - 1];
     browser.storage.local.set({ 'jushoai:data': arguments[0] }).then(() => done());`,
    PROFILE_DATA,
  );
  await closeExtensionPage(driver, home);
}

const CHROME_ADDON_DIR = resolve('dist/chrome-mv3');

// ---------------------------------------------------------------------------
// Chrome driver version preflight
// ---------------------------------------------------------------------------
// The I/O shell of the pure driver-version.ts decision: it collects the two
// `--version` outputs (installed Chrome and the chromedriver Selenium Manager
// resolves), then startChromeDriver fails fast on mismatch / unavailable with
// the repair instructions instead of letting the session die on a silently
// reused stale cached driver (locally: cached 154 vs installed Chrome 156).

// One `--version` probe. Returns the trimmed stdout, null on any failure
// (non-zero exit, spawn error, timeout) so the caller decides the policy.
function binaryVersionOutput(path: string): string | null {
  const res = spawnSync(path, ['--version'], { encoding: 'utf8', timeout: 20_000 });
  return res.status === 0 && res.stdout ? res.stdout.trim() : null;
}

// Resolves the chromedriver through the bundled Selenium Manager CLI — the
// exact resolution build() performs (same binary, same args, same cache env).
// Returns the parsed paths, null when the CLI is missing, fails, or does not
// resolve a driver (offline, no matching cached driver): the caller treats
// that as "unavailable" rather than falling back to any cached binary.
function seleniumManagerPaths(chromeBinOverride?: string): { driverPath: string; browserPath: string } | null {
  const dir = ({
    darwin: 'macos',
    win32: 'windows',
    linux: process.arch === 'arm64' ? 'linux-arm64' : 'linux-x86_64',
  } as Record<string, string | undefined>)[process.platform] ?? 'macos';
  const file = process.platform === 'win32' ? 'selenium-manager.exe' : 'selenium-manager';
  const bin = process.env.SE_MANAGER_PATH ?? resolve('node_modules', 'selenium-webdriver', 'bin', dir, file);
  if (!existsSync(bin)) return null;
  const args = ['--browser', 'chrome', '--language-binding', 'javascript', '--output', 'json'];
  if (chromeBinOverride) args.push('--browser-path', resolve(chromeBinOverride));
  const res = spawnSync(bin, args, { encoding: 'utf8', timeout: 180_000 });
  if (res.status !== 0 || !res.stdout) return null;
  try {
    const parsed = JSON.parse(res.stdout) as { result?: { driver_path?: string; browser_path?: string } };
    const driverPath = parsed.result?.driver_path;
    if (!driverPath) return null;
    return { driverPath, browserPath: parsed.result?.browser_path ?? '' };
  } catch {
    return null;
  }
}

// Opt-in repair (JUSHOAI_DRIVER_DOWNLOAD=1): when Selenium Manager cannot
// resolve a matching driver, @puppeteer/browsers downloads chromedriver@<major>
// into the wired cache and the resolved binary path comes back. Opt-in because
// it is a network request beyond Selenium Manager's own resolution.
async function downloadMatchingDriver(major: string): Promise<string | null> {
  if (process.env.JUSHOAI_DRIVER_DOWNLOAD !== '1') return null;
  try {
    const { stdout } = await execFileAsync(
      'npx',
      ['-y', '@puppeteer/browsers', 'install', `chromedriver@${major}`, '--path', process.env.SE_CACHE_PATH ?? SE_CACHE_DIR],
      { timeout: 180_000, encoding: 'utf8' },
    );
    // The install output ends with "chromedriver@<version> <binary path>".
    const last = stdout.trim().split('\n').pop() ?? '';
    const binary = last.trim().split(/\s+/).pop() ?? '';
    return binary && existsSync(binary) ? binary : null;
  } catch {
    return null;
  }
}

// Collects the version inputs and decides: match → the resolved binary is
// passed to the session so the verified binary is the used one; mismatch or
// unavailable → the repair message (the opt-in download runs first when
// JUSHOAI_DRIVER_DOWNLOAD=1).
async function checkChromeDriver(): Promise<DriverVersionCheck> {
  if (!process.env.SE_CACHE_PATH) process.env.SE_CACHE_PATH = SE_CACHE_DIR;
  const bin = chromeBinary();
  const sm = seleniumManagerPaths(bin);
  const chromeBin = bin ?? (sm?.browserPath || undefined);
  const chromeVersion = chromeBin ? binaryVersionOutput(chromeBin) : null;
  const smDriverPath = sm?.driverPath ?? null;
  const driverBin = process.env.CHROMEDRIVER_BIN ?? smDriverPath;
  let driverPath = driverBin;
  let driverVersion = driverPath ? binaryVersionOutput(driverPath) : null;
  let status = driverVersionStatus(chromeVersion, driverVersion);
  // JUSHOAI_DRIVER_DOWNLOAD=1 can silently replace a mismatching explicit CHROMEDRIVER_BIN with the downloaded match below (intentional precedence).
  if (status !== 'match') {
    const major = parseMajorVersion(chromeVersion ?? '');
    const downloaded = major ? await downloadMatchingDriver(major) : null;
    const downloadedVersion = downloaded ? binaryVersionOutput(downloaded) : null;
    if (downloadedVersion && driverVersionStatus(chromeVersion, downloadedVersion) === 'match') {
      driverPath = downloaded;
      driverVersion = downloadedVersion;
      status = 'match';
    }
  }
  return {
    status,
    chromeMajor: parseMajorVersion(chromeVersion ?? ''),
    driverMajor: parseMajorVersion(driverVersion ?? ''),
    driverPath,
    browserPath: chromeBin ?? null,
    cachePath: process.env.SE_CACHE_PATH ?? SE_CACHE_DIR,
    // The raw platform rides the check so a fail-safe unknown platform is named
    // in the repair message instead of staying opaque.
    platform: process.platform,
  };
}

// Chrome ignores --force-prefers-color-scheme (verified on Chrome 157: the
// CSS media query keeps evaluating light under the flag, so a flag-only dark
// session renders light tokens). The scheme is therefore realized through
// the WebDriver BiDi media-features override for BOTH sessions — the
// emulation fallback for when the flag is insufficient. The flag stays as a
// belt-and-braces argument for builds that still honor it. The session
// already rides BiDi for the extension install; the override is
// session-global and survives navigations. Without the override the light
// session follows the OS appearance (e.g. a dark-mode Mac renders the dark
// banner token and the light pins fail), which is how the light suite broke
// on this machine before the override was extended to it.
async function forceChromeColorScheme(
  driver: WebDriver,
  scheme: PrefersColorScheme,
): Promise<void> {
  const bidi = await (driver as WebDriver & {
    getBidi(): Promise<{ send(command: { method: string; params: unknown }): Promise<unknown> }>;
  }).getBidi();
  await bidi.send({
    method: 'emulation.setMediaFeaturesOverride',
    params: { features: { 'prefers-color-scheme': scheme } },
  });
}

// Chrome: the extension id is assigned at install time, so it is resolved via
// BiDi webextension.install (no id is written down) and the options page is
// addressed with the returned id.
export async function startChromeDriver(scheme: PrefersColorScheme = 'light'): Promise<{ driver: WebDriver; extensionId: string }> {
  if (!existsSync(CHROME_ADDON_DIR)) throw new Error('dist/chrome-mv3 is missing: run `make build` first');
  // Fail fast on a version mismatch or an unresolved driver: the
  // message carries both majors and the repair paths instead of letting the
  // session build die on whatever cached driver Selenium Manager fell back to.
  const check = await checkChromeDriver();
  if (check.status !== 'match') {
    throw new Error(driverVersionFailureMessage(check));
  }
  const options = new chrome.Options();
  // Flag assembly lives in chrome-flags.ts: --no-sandbox is added only in a
  // container or CI, where the browser sandbox and /dev/shm are unavailable;
  // local runs keep the browser sandbox enabled.
  // Prefer the explicit/installed Chrome, otherwise use the exact browser
  // Selenium Manager resolved for the version check (the cache-only Chrome for
  // Testing installation has no /Applications binary to discover).
  const bin = resolveChromeBrowserPath({
    chromeBin: process.env.CHROME_BIN,
    candidates: CHROME_CANDIDATES,
    seleniumManagerBrowserPath: check.browserPath,
    pathExists: existsSync,
  });
  if (bin) options.setBinaryPath(bin);
  options.addArguments(...chromeLaunchArgs(process.env, { scheme }));
  options.enableBidi();
  const builder = new Builder().forBrowser('chrome').setChromeOptions(options);
  // The verified binary is the used one: an explicit service path skips the
  // second Selenium Manager resolution inside build().
  if (check.driverPath) {
    builder.setChromeService(new chrome.ServiceBuilder(check.driverPath));
  }
  const driver = await builder.build();
  const ext = await (driver as WebDriver & { installWebExtension(p: string): Promise<{ id: string }> })
    .installWebExtension(CHROME_ADDON_DIR);
  await forceChromeColorScheme(driver, scheme);
  return { driver, extensionId: ext.id };
}

export async function seedChromeProfile(driver: WebDriver, extensionId: string): Promise<void> {
  await driver.get(`chrome-extension://${extensionId}/options.html`);
  await driver.wait(
    async () => (await driver.executeScript('return document.readyState')) === 'complete',
    15_000, 'chrome options page did not load',
  );
  await driver.executeAsyncScript(
    `const done = arguments[arguments.length - 1];
     chrome.storage.local.set({ 'jushoai:data': arguments[0] }).then(() => done());`,
    PROFILE_DATA,
  );
}

// ---------------------------------------------------------------------------
// Selector dictionary (intent-named)
// ---------------------------------------------------------------------------
// Every selector of the extension's own UI lives here and only here, named by
// intent, so a UI change edits one dictionary instead of sweeping scenarios.
// Sample-form fixture ids (#ln, #pref, ...) are the fixtures' own contract and
// stay in scenarios.

// Closed-shadow UI selectors. The values are contracts and stay as-is; only
// the names are new.
const SHADOW_SELECTORS = {
  // The fill trigger is any non-badge button in the banner (the badge is a
  // status label, not the fill action).
  fillButton: 'button:not(.badge)',
  // Primary action of the preview panel; the fill-one confirm dialog applies
  // through the same button.
  applyButton: 'button.primary',
  // Form button badge carrying data-status (the error notice included).
  badge: '.badge',
  // Result-mode report button (matched further by its text, see below).
  reportButton: 'button.report',
  // Preview panel (result mode included).
  panel: '.panel',
  // Banner wrapper: the translucent background and the drag event target.
  bannerWrap: '.wrap',
} as const;

// The report button is matched by text on top of its class: the undo button
// once shared the 'report' class and sat first, so a class-only selector
// landed on it. Contract value, asserted through reportButton().
const REPORT_BUTTON_TEXT = 'issueで報告';

// Options page is light DOM: buttons and notices are reachable with plain
// selectors. Save buttons exist in more than one section with the same label,
// so button xpaths stay scoped to their section holder. The holder ids
// (#app/#ai-app/#exclusion-app/#mapping-app/#audit-app) are the page's own
// structure and are kept as-is.
export const OPTIONS_SELECTORS = {
  // #exclusion-app: excluded-page list and its apply.
  exclusionInput: '#exclusion-app input',
  exclusionAddButton: `//*[@id='exclusion-app']//button[text()='追加']`,
  exclusionApplyButton: '#exclusion-app button.primary',
  exclusionRemoveButton: '#exclusion-app .exclusion-list button',
  exclusionSavedNotice: '#exclusion-app .saved',
  // #profiles / #addresses: card lists and per-section actions.
  profilesSection: '#profiles',
  profileCards: '#profiles fieldset',
  addressCards: '#addresses fieldset',
  saveProfileButton: `//*[@id='profiles']//button[text()='保存']`,
  saveAddressButton: `//*[@id='addresses']//button[text()='保存']`,
  deleteProfileButton: `//*[@id='profiles']//button[text()='このプロファイルを削除']`,
  // #transfer-app: backup reminder and the export button it pairs with.
  backupNudge: '#transfer-app .backup-nudge',
  backupLastExport: '#transfer-app .backup-last-export',
  backupExportButton: `//*[@id='transfer-app']//button[text()='JSON でエクスポート']`,
  backupNudgeCloseButton: `//*[@id='transfer-app']//*[contains(@class,'backup-nudge')]//button[text()='閉じる']`,
  // #float-root: guide buttons and notices.
  trialBothButton: `//*[@id='float-root']//button[text()='架空の名前と住所を作って試す']`,
  trialProfileButton: `//*[@id='float-root']//button[text()='架空の名前を作って試す']`,
  trialAddressButton: `//*[@id='float-root']//button[text()='架空の住所を作って試す']`,
  guideToAddressesButton: `//*[@id='float-root']//button[text()='住所を登録する']`,
  guideToProfilesButton: `//*[@id='float-root']//button[text()='名前を登録する']`,
  guide: '#float-root .float-guide',
  guideCloseButton: '#float-root .float-guide .float-close',
  savedToast: '#float-root .float-toast',
  errorToast: '#float-root .float-error',
  errorToastCloseButton: '#float-root .float-error .float-close',
  // #side: section navigation; aria-current pins the active tab.
  sideNavLinks: '#side nav a[data-section]',
  sideNavAddressesLink: '#side nav a[data-section="addresses"]',
  sideNavProfilesLink: '#side nav a[data-section="profiles"]',
  // Provider select options of the settings page.
  providerOptions: 'select option',
} as const;

// Dismisses the floating guide through its × 一時非表示 button — the same
// click dismissGuideForSession binds — when the guide is shown. A no-op when
// it is absent (guideState hides it once every side has a valid entry or the
// session flag is set), so a caller can dismiss unconditionally. Deleting a
// side's last entry re-enters the guide's trial mode, which re-shows the
// fixed overlay over the page top; a real user clears it before touching the
// buttons it covers (CI job 123974733509: ElementClickInterceptedError on a
// covered 保存 click).
export async function dismissGuideIfPresent(driver: WebDriver): Promise<void> {
  if ((await driver.findElements(By.css(OPTIONS_SELECTORS.guide))).length === 0) return;
  await driver.findElement(By.css(OPTIONS_SELECTORS.guideCloseButton)).click();
  await driver.wait(async () =>
    (await driver.findElements(By.css(OPTIONS_SELECTORS.guide))).length === 0,
  10_000, 'guide did not hide');
}

// ---------------------------------------------------------------------------
// Closed-shadow read seam
// ---------------------------------------------------------------------------
// Every read of the JushoAI shadow UI goes through this seam and only through
// it: the div[data-jushoai] host scan lives here as one loop shared by all
// readers, each closed shadow root is opened through its host element, and
// every reader picks one of exactly three wait policies:
// - pollShadow:       driver.wait over the seam read, 15s, throws on timeout
//                     (clickInShadow: the click is required for the flow)
// - pollShadowOrNull: the same poll with the timeout caught into null
//                     (reportButton/badgeNotice: null IS the clean-apply
//                     result; a throwing wait makes those scenarios flaky)
// - no wait:          a single seam read the caller wraps in its own
//                     driver.wait (resultPanelText, panelChildTags, bannerWrap)

// The one mount hook of the extension UI: the content script drops one host
// element per page, and every closed-shadow read plus the light-DOM host
// helpers key off this attribute.
export const HOST_SELECTOR = 'div[data-jushoai]';
const SHADOW_WAIT_MS = 15_000;

// selenium's ShadowRoot type: closed shadow roots are reachable from tests
// only through the host element, so the type is derived from WebElement.
type ShadowRootOf = Awaited<ReturnType<WebElement['getShadowRoot']>>;

// One read inside one closed shadow root. Returning null moves the scan to
// the next host; a throw propagates to the reader.
type ShadowRead<T> = (root: ShadowRootOf) => Promise<T | null> | T | null;

// One error class per remote end for a host destroyed between findElements
// and getShadowRoot: a removed element reports stale element reference, and
// Chrome reports detached shadow root when the element reference still
// resolves but the shadow root no longer does. The runtime library types the
// second class, @types/selenium-webdriver does not, hence the name match. A
// UI that failed to mount reports no such shadow root instead, which stays a
// failure.
function isDestroyedHostError(err: unknown): boolean {
  return err instanceof error.StaleElementReferenceError
    || (err instanceof error.WebDriverError && err.name === 'DetachedShadowRootError');
}

// The seam's one host scan: every mounted JushoAI host in DOM order, each
// closed shadow root opened through its host element. A host destroyed while
// the scan holds it has no UI to read: the scan skips it and the next poll
// tick re-acquires the live hosts, leaving every wait policy's timeout and
// null contract untouched. Any other error still propagates to the reader.
async function* shadowRootsOf(driver: WebDriver): AsyncGenerator<ShadowRootOf> {
  for (const host of await driver.findElements(By.css(HOST_SELECTOR))) {
    const root = await host.getShadowRoot().catch((err: unknown) => {
      if (!isDestroyedHostError(err)) throw err;
      return null;
    });
    if (root) yield root;
  }
}

// First non-null read across the host scan, or null when no host yields one.
async function firstFromShadow<T>(driver: WebDriver, read: ShadowRead<T>): Promise<T | null> {
  for await (const root of shadowRootsOf(driver)) {
    const found = await read(root);
    if (found !== null) return found;
  }
  return null;
}

// First element matching css inside one closed shadow root (the per-host
// lookup the pre-seam readers each re-implemented), or null.
async function firstIn(root: ShadowRootOf, css: string): Promise<WebElement | null> {
  const found = await root.findElements(By.css(css));
  return found[0] ?? null;
}

// Poll-then-throw wait policy: polls the seam read until it yields a value;
// on timeout the error carries `message`.
function pollShadow<T>(driver: WebDriver, read: ShadowRead<T>, message: string): Promise<T | null> {
  return driver.wait(() => firstFromShadow(driver, read), SHADOW_WAIT_MS, message);
}

// Poll-then-null wait policy: the same poll with any failure (timeout or a
// failing read) resolved as null.
async function pollShadowOrNull<T>(driver: WebDriver, read: ShadowRead<T>, message: string): Promise<T | null> {
  try {
    return await pollShadow(driver, read, message);
  } catch {
    return null;
  }
}

// Fill trigger of the banner: any non-badge button (the badge is a status
// label, not the fill action). The selector value is a contract.
export async function clickFillButton(driver: WebDriver): Promise<void> {
  await clickInShadow(driver, SHADOW_SELECTORS.fillButton);
}

// Apply button of the preview panel; the fill-one confirm dialog
// applies through the same primary button.
export async function clickApplyButton(driver: WebDriver): Promise<void> {
  await clickInShadow(driver, SHADOW_SELECTORS.applyButton);
}

// Clicks one element of the shadow UI through the seam. The UI lives in closed
// shadow roots; WebDriver can still reach them through the host element. Wait
// policy (unchanged): poll 15s, then throw — the click is required for the flow.
export async function clickInShadow(driver: WebDriver, css: string): Promise<void> {
  await pollShadow(driver, async (root) => {
    const el = await firstIn(root, css);
    if (!el) return null;
    await el.click();
    return el;
  }, `no [data-jushoai] shadow element matched ${css}`);
}

export async function valueOf(driver: WebDriver, id: string): Promise<string> {
  return (await driver.findElement(By.id(id)).getAttribute('value')) ?? '';
}

// Number of banner hosts the content script mounted on the page. Light-DOM
// count: the host element is ordinary even though its shadow root is closed.
export async function mountedHosts(driver: WebDriver): Promise<number> {
  return (await driver.findElements(By.css(HOST_SELECTOR))).length;
}

// First mounted banner host, for actions that target the host element itself
// (the drag gesture bubbles from the host to the window-level listeners).
export async function bannerHost(driver: WebDriver): Promise<WebElement> {
  return driver.findElement(By.css(HOST_SELECTOR));
}

// Reads the result-mode report button out of the shadow DOM. Resolves
// null when the preview closed (clean apply) instead of entering result mode.
// Wait policy (unchanged): poll 15s, then catch the timeout into null.
export async function reportButton(driver: WebDriver): Promise<WebElement | null> {
  // Matches by text, not just the button class: the undo button once shared
  // the 'report' class and sat first, so a class-only selector landed on it.
  return pollShadowOrNull(driver, async (root) => {
    for (const el of await root.findElements(By.css(SHADOW_SELECTORS.reportButton))) {
      if ((await el.getText())?.includes(REPORT_BUTTON_TEXT)) return el;
    }
    return null;
  }, 'no [data-jushoai] report button found');
}

// Visible text of the preview panel (result mode included), for asserting the
// result breakdown without following the report link anywhere. No-wait
// policy: a single seam read; the caller wraps it in driver.wait when needed.
// The read never stops the scan early: the text aggregates across all hosts.
export async function resultPanelText(driver: WebDriver): Promise<string> {
  const texts: string[] = [];
  for await (const root of shadowRootsOf(driver)) {
    for (const panel of await root.findElements(By.css(SHADOW_SELECTORS.panel))) {
      texts.push((await panel.getText()) ?? '');
    }
  }
  return texts.join('\n');
}

// Reads the form button badge (status + text) out of the shadow DOM. The
// partial-application banner lands here via showError as
// data-status="error"; a clean run leaves a non-error status. Wait policy
// (unchanged): poll 15s, then catch the timeout into null.
export async function badgeNotice(driver: WebDriver): Promise<{ status: string | null; text: string } | null> {
  return pollShadowOrNull(driver, async (root) => {
    const badge = await firstIn(root, SHADOW_SELECTORS.badge);
    if (!badge) return null;
    return {
      status: await badge.getAttribute('data-status'),
      text: (await badge.getText()) ?? '',
    };
  }, 'no [data-jushoai] badge found');
}

// Direct-child tags of the first .panel in any JushoAI shadow root, for
// pinning panel assembly order in a real browser (heading first, actions
// last — the DOM order is the visual order). Resolves [] when no panel exists.
// No-wait policy: a single seam read; the caller wraps it in driver.wait.
export async function panelChildTags(driver: WebDriver): Promise<string[]> {
  return (await firstFromShadow(driver, async (root) => {
    const panels = await root.findElements(By.css(SHADOW_SELECTORS.panel));
    if (panels.length === 0) return null;
    const tags: string[] = [];
    for (const kid of await panels[0]!.findElements(By.xpath('./*'))) {
      const tag = (await kid.getTagName()).toLowerCase();
      const cls = await kid.getAttribute('class');
      tags.push(cls ? `${tag}.${cls}` : tag);
    }
    return tags;
  })) ?? [];
}

// Banner wrapper element (.wrap): carries the translucent background and
// receives the drag events. No-wait policy: a single seam read; the caller
// wraps it in driver.wait when the banner may still be mounting.
export async function bannerWrap(driver: WebDriver): Promise<WebElement | null> {
  return firstFromShadow(driver, (root) => firstIn(root, SHADOW_SELECTORS.bannerWrap));
}

// Preview panel element (.panel): carries the theme tokens the dark-session
// scenarios read as computed colors. No-wait policy: a single seam read; the
// caller wraps it in driver.wait when the panel may still be mounting.
export async function panelElement(driver: WebDriver): Promise<WebElement | null> {
  return firstFromShadow(driver, (root) => firstIn(root, SHADOW_SELECTORS.panel));
}

export { By, until };
