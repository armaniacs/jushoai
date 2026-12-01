# ドキュメントサイトリデザイン 実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ドキュメントサイト(site/)を「帳票の紙 × 朱印」の方針でリデザインし、既存のビルド検査・site テスト・アクセシビリティを維持する。

**Architecture:** 見た目の変更を `site/assets/site.css` の書き直しに集約し、DOM の変更は `site/lib/landing.ts`(ヒーロー再構成とセクションのマークアップ)と i18n のキー 2 件削除に限定する。`layout.ts`・`mocks.ts`・`guides-index.ts`・`feedback.ts`・ビルド機構は変更しない。設計書は `docs/superpowers/specs/2026-12-02-site-redesign-design.md`、PBI は `pbi/2026-12-02-292-feat-site-redesign.md`。

**Tech Stack:** 自作静的サイトビルド(Node 組込型除去 + 相対 import に `.ts`)、Vitest、vanilla CSS。外部フォント・CDN は使わない。

**進め方:** AGENTS.md の方針によりサブエージェント駆動。タスクごとにサブエージェントへ委譲し、brief・report を `.superpowers/sdd/` に置く。シェルで `cd` せず、リポジトリ内のパスは `/Users/yaar/Playground/JushoAI` からの絶対パスで指定する。

---

### Task 1: リデザインの pin テストを先に追加して赤にする

**Files:**
- Modify: `tests/site/landing.test.ts`(`describe('renderLanding')` 内、`it('escapes strings from the dictionary')` の前あたり)

- [ ] **Step 1: 失敗するテストを書く**

`describe('renderLanding', () => {` ブロック内に追加する:

```ts
  it.each(['ja', 'en'] as const)('renders a chip-free hero with one primary action and the product stage for %s', async (lang) => {
    const s = await load(lang);
    const html = renderLanding({ lang, base: '/', s });
    const start = html.indexOf('<section class="hero">');
    const hero = html.slice(start, html.indexOf('</section>', start));
    expect(hero).not.toContain('eyebrow');
    // class attribute match, not substring: the stage mocks carry `mock-btn primary`.
    expect(hero.split('class="btn primary"').length - 1).toBe(1);
    expect(hero).toContain('stage-form');
    expect(hero).toContain('stage-side');
    expect(hero).toContain('stage-float');
  });
```

- [ ] **Step 2: 落ちることを確認する**

Run: `npx vitest run tests/site/landing.test.ts`
Expected: 追加したテストが FAIL(現行のヒーローは eyebrow を含み、`stage-*` を含まないため)。他のテストは PASS のまま。

- [ ] **Step 3: コミットする**

```bash
git add tests/site/landing.test.ts
git commit -m "test(site): ヒーローの再設計を pin するテストを追加する"
```

### Task 2: i18n のキー削除と landing.ts の再構成

**Files:**
- Modify: `site/i18n/ja.json`(`hero` オブジェクト)
- Modify: `site/i18n/en.json`(`hero` オブジェクト)
- Modify: `site/lib/landing.ts`(全面書き換え)

- [ ] **Step 1: 両言語から `hero.eyebrow` と `hero.ctaFeedback` を削除する**

`site/i18n/ja.json` の hero を次に置き換える(eyebrow 行と ctaFeedback 行を削除。他の行は 1 字も変えない):

```json
  "hero": {
    "titleBefore": "日本式フォームの氏名・フリガナ・住所を、",
    "titleEmphasis": "正しい欄に、正しい形で",
    "tagline": "姓と名、フリガナ、都道府県から番地まで細かく分かれた入力欄を、1 回のクリックで埋めます。入力する前に、プレビューで確認できます。",
    "ctaInstall": "インストール方法",
    "ctaGuide": "ガイドを読む"
  },
```

`site/i18n/en.json` の hero を次に置き換える:

```json
  "hero": {
    "titleBefore": "Names, furigana and addresses on Japanese forms, ",
    "titleEmphasis": "in the right fields and the right format",
    "tagline": "Forms split into family name, given name, furigana and prefecture-to-street fields get filled in one click. You review everything in a preview first.",
    "ctaInstall": "How to install",
    "ctaGuide": "Read the guides"
  },
```

- [ ] **Step 2: landing.ts を全面書き換える**

`site/lib/landing.ts` の全体を次で置き換える:

```ts
import { escapeHtml, videoFacade } from './markdown.ts';
import { mockButton, mockForm, mockGuide, mockPreview } from './mocks.ts';
import type { Chrome } from './layout.ts';
import { REPO_URL, renderFeedbackSection, type FeedbackStrings } from './feedback.ts';
import { pageUrl, amoStoreUrl, edgeStoreUrl, storeUrl, type Lang } from './site.ts';

interface Titled { title: string; body: string }

export interface Strings {
  meta: { title: string; description: string };
  chrome: Chrome;
  hero: { titleBefore: string; titleEmphasis: string; tagline: string; ctaInstall: string; ctaGuide: string };
  features: { title: string; items: Titled[] };
  demo: { title: string; lead: string; iframeTitle: string; link: string; gifAlt: string; gifCaption: string };
  mock: {
    uiNote: string; captionButton: string; captionPreview: string; captionGuide: string;
    captionForm: string; before: string; after: string;
  };
  steps: { title: string; items: Titled[] };
  fields: { title: string; items: Titled[] };
  providers: { title: string; lead: string; items: { name: string; body: string }[] };
  safety: { title: string; lead: string; items: Titled[]; link: string };
  privacy: { title: string; items: Titled[]; link: string };
  install: { title: string; steps: string[]; store: string; storeNote: string; edgeStore: string; edgeStoreNote: string; amoStore: string; amoStoreNote: string; more: string; releases: string };
  faq: { title: string; items: { q: string; a: string }[]; more: string };
  feedback: FeedbackStrings;
  license: { title: string; body: string; link: string };
  guides: { title: string; lead: string };
}

const e = escapeHtml;

// The demo lives on YouTube. The page renders a click-to-load facade instead
// of the player iframe, so loading the page sets no YouTube cookies and
// fetches nothing from YouTube before the visitor presses play. The id stays
// in code (not in the dictionary) because dictionary strings go through
// escapeHtml; the id is embedded into the facade markup by videoFacade.
const VIDEO_ID = 'Y3y9ofrsyFo';
const VIDEO_WATCH_URL = `https://www.youtube.com/watch?v=${VIDEO_ID}`;

export function renderLanding(p: { lang: Lang; base: string; s: Strings }): string {
  const { s } = p;
  const u = (path: string) => pageUrl(p.base, p.lang, path);
  const duo = (items: Titled[]) =>
    `<div class="duo">${items.map((i) => `<section><h3>${e(i.title)}</h3><p>${e(i.body)}</p></section>`).join('')}</div>`;

  return `<section class="hero"><div class="wrap">
<h1>${e(s.hero.titleBefore)}<em>${e(s.hero.titleEmphasis)}</em></h1>
<p class="tagline">${e(s.hero.tagline)}</p>
<div class="actions"><a class="btn primary" href="#install">${e(s.hero.ctaInstall)}</a><a class="btn-link" href="${u('guides/')}">${e(s.hero.ctaGuide)}</a></div>
<div class="stage"><div class="stage-float">${mockButton()}</div><div class="stage-body"><div class="stage-form">${mockForm(true, s.mock.after)}</div><div class="stage-side">${mockPreview()}</div></div></div>
</div></section>

<section class="block" id="features"><div class="wrap">
<h2 class="section-title">${e(s.features.title)}</h2>
${duo(s.features.items)}
<div class="showcase">
<figure>${mockPreview()}<figcaption>${e(s.mock.captionPreview)}</figcaption></figure>
<figure>${mockForm(false, s.mock.before)}<figcaption>${e(s.mock.before)}</figcaption></figure>
<figure>${mockForm(true, s.mock.after)}<figcaption>${e(s.mock.captionForm)} (${e(s.mock.after)})</figcaption></figure>
</div>
${p.lang === 'en' ? `<p class="note ui-note">${e(s.mock.uiNote)}</p>` : ''}
</div></section>

<section class="block" id="demo"><div class="wrap narrow">
<h2 class="section-title">${e(s.demo.title)}</h2>
<p class="section-lead">${e(s.demo.lead)}</p>
<figure class="demo-gif"><video width="1280" height="720" muted loop autoplay playsinline controls preload="metadata"><source src="${p.base}assets/demo.mp4" type="video/mp4"><img src="${p.base}assets/demo.gif" alt="${e(s.demo.gifAlt)}" loading="lazy" decoding="async" width="1280" height="720"></video><figcaption>${e(s.demo.gifCaption)}</figcaption></figure>
${videoFacade(VIDEO_ID, s.demo.iframeTitle)}
<p class="note"><a href="${VIDEO_WATCH_URL}" target="_blank" rel="noopener noreferrer">${e(s.demo.link)}</a></p>
</div></section>

<section class="block soft" id="steps"><div class="wrap">
<h2 class="section-title">${e(s.steps.title)}</h2>
<ol class="steps">${s.steps.items.map((i) => `<li><h3>${e(i.title)}</h3><p>${e(i.body)}</p></li>`).join('')}</ol>
</div></section>

<section class="block" id="fields"><div class="wrap">
<h2 class="section-title">${e(s.fields.title)}</h2>
<ul class="fieldlist">${s.fields.items.map((i) => `<li><h3>${e(i.title)}</h3><p>${e(i.body)}</p></li>`).join('')}</ul>
</div></section>

<section class="block soft" id="providers"><div class="wrap">
<h2 class="section-title">${e(s.providers.title)}</h2>
<p class="section-lead">${e(s.providers.lead)}</p>
<div class="panel">${s.providers.items.map((i) => `<div class="row"><h3>${e(i.name)}</h3><p>${e(i.body)}</p></div>`).join('')}</div>
<div class="showcase"><figure>${mockGuide()}<figcaption>${e(s.mock.captionGuide)}</figcaption></figure>
<figure>${mockButton()}<figcaption>${e(s.mock.captionButton)}</figcaption></figure></div>
</div></section>

<section class="block" id="safety"><div class="wrap">
<h2 class="section-title">${e(s.safety.title)}</h2>
<p class="section-lead">${e(s.safety.lead)}</p>
${duo(s.safety.items)}
<p class="note"><a href="${u('guides/safety/')}">${e(s.safety.link)}</a></p>
</div></section>

<section class="block soft" id="privacy"><div class="wrap">
<h2 class="section-title">${e(s.privacy.title)}</h2>
${duo(s.privacy.items)}
<p class="note"><a href="${u('guides/privacy/')}">${e(s.privacy.link)}</a></p>
</div></section>

<section class="block" id="install"><div class="wrap narrow">
<h2 class="section-title">${e(s.install.title)}</h2>
<ol class="install-steps">${s.install.steps.map((t) => `<li>${e(t)}</li>`).join('')}</ol>
<div class="storelist">
<p><a class="btn primary" href="${e(storeUrl(p.lang))}" target="_blank" rel="noopener noreferrer">${e(s.install.store)}</a> <span class="note">${e(s.install.storeNote)}</span></p>
<p><a class="btn" href="${e(edgeStoreUrl(p.lang))}" target="_blank" rel="noopener noreferrer">${e(s.install.edgeStore)}</a> <span class="note">${e(s.install.edgeStoreNote)}</span></p>
<p><a class="btn" href="${e(amoStoreUrl(p.lang))}" target="_blank" rel="noopener noreferrer">${e(s.install.amoStore)}</a> <span class="note">${e(s.install.amoStoreNote)}</span></p>
<p><a class="btn" href="${e(REPO_URL)}/releases/latest" target="_blank" rel="noopener noreferrer">${e(s.install.releases)}</a></p>
</div>
<p class="note"><a href="${u('guides/getting-started/')}">${e(s.install.more)}</a></p>
</div></section>

${renderFeedbackSection(s.feedback)}

<section class="block" id="license"><div class="wrap narrow">
<h2 class="section-title">${e(s.license.title)}</h2>
<p>${e(s.license.body)}</p>
<p><a href="${u('guides/license/')}">${e(s.license.link)}</a></p>
</div></section>

<section class="block" id="faq" aria-labelledby="faq-heading"><div class="wrap narrow">
<h2 class="section-title" id="faq-heading">${e(s.faq.title)}</h2>
${s.faq.items.map((i) => `<details class="faq"><summary>${e(i.q)}</summary><p>${e(i.a)}</p></details>`).join('\n')}
<p><a href="${u('guides/troubleshooting/')}">${e(s.faq.more)}</a></p>
</div></section>`;
}
```

- [ ] **Step 3: テストを確認する**

Run: `npx vitest run tests/site/landing.test.ts && npx vitest run tests/site/build.test.ts tests/site/validate-guides.test.ts`
Expected: 全 PASS。Task 1 の pin が緑になり、辞書の形対称(diffShape)も壊れていない。

- [ ] **Step 4: ビルドが通ることを確認する**

Run: `make site`
Expected: `built 32 pages` + `site check passed`(CSS はまだ旧いので見た目は崩れているが、検査は通る)。

- [ ] **Step 5: コミットする**

```bash
git add site/i18n/ja.json site/i18n/en.json site/lib/landing.ts
git commit -m "feat(site): ヒーローに製品ステージを置き、セクションを罫線構成に組み直す"
```

### Task 3: site.css を全面書き直す

**Files:**
- Modify: `site/assets/site.css`(全面書き換え)

- [ ] **Step 1: site.css の全体を次で置き換える**

`markdown.ts` が出力する `code` / `copy` / `tip` / `table-wrapper` / `video video-facade` / `video-facade-*` と、`feedback.ts` の `feedback-box`、mock 関連(`mock*`)のセレクタはすべて維持する。

```css
*, *::before, *::after { box-sizing: border-box; }
:root {
  color-scheme: light dark;
  accent-color: var(--accent);
  --bg: #ffffff; --bg-soft: #f6f7fa; --card: #ffffff; --line: #e3e6ee;
  --text: #14161b; --muted: #566075;
  --accent: #d63a3a; --accent-text: #c42f2f;
  --btn-bg: #d63a3a; --btn-text: #ffffff;
  --code-bg: #f2f4f8; --radius: 8px; --max: 1080px;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #14161b; --bg-soft: #1a1d24; --card: #212530; --line: #2f3441;
    --text: #e8eaf0; --muted: #a3abbd;
    --accent: #ff5757; --accent-text: #ff7a7a;
    --btn-bg: #ff5757; --btn-text: #14161b;
    --code-bg: #0f1115;
  }
}
html { scroll-behavior: smooth; scroll-padding-top: 76px; }
body {
  margin: 0; background: var(--bg); color: var(--text); line-height: 1.75;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Hiragino Sans", "Yu Gothic UI", Roboto, sans-serif;
}
a { color: var(--accent-text); }
a:hover { text-decoration: underline; }
:focus-visible { outline: 3px solid var(--accent-text); outline-offset: 2px; border-radius: 4px; }
img { max-width: 100%; height: auto; }
.skip { position: absolute; left: -999px; top: 0; background: var(--btn-bg); color: var(--btn-text); padding: .5rem 1rem; z-index: 200; }
.skip:focus { left: 0; }

/* Navigation */
.nav {
  position: sticky; top: 0; z-index: 100; display: flex; align-items: center; justify-content: space-between;
  gap: 1rem; padding: .55rem 1.5rem; min-height: 60px;
  background: color-mix(in srgb, var(--bg) 88%, transparent);
  backdrop-filter: blur(12px); border-bottom: 1px solid var(--line);
}
.logo { display: inline-flex; align-items: center; gap: .6rem; font-weight: 800; font-size: 1.08rem; letter-spacing: -.01em; color: var(--text); text-decoration: none; }
.logo-tile { display: inline-grid; place-items: center; width: 36px; height: 36px; background: #fff; border-radius: 8px; border: 1px solid var(--line); }
.nav nav { display: flex; align-items: center; gap: 1.25rem; flex-wrap: wrap; }
.nav nav a { color: var(--text); text-decoration: none; font-size: .95rem; }
.nav nav a:hover { color: var(--accent-text); }
/* Current-page marker: underline + bold, never color alone (WCAG 1.4.1). */
.nav nav a[aria-current="page"] { text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 4px; font-weight: 700; }
.nav .lang { border: 1px solid var(--line); border-radius: 999px; padding: .15rem .8rem; }
.nav nav a.cta { background: var(--btn-bg); color: var(--btn-text); border-radius: 999px; padding: .2rem .9rem; font-weight: 600; }
.nav nav a.cta:hover { color: var(--btn-text); text-decoration: underline; }

/* Layout */
main { display: block; }
.wrap { max-width: var(--max); margin: 0 auto; padding: 0 1.5rem; }
section.block { padding: 5rem 0; }
section.block.soft { background: var(--bg-soft); border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); }
h1, h2, h3 { line-height: 1.3; }
.section-title { font-size: clamp(1.5rem, 3vw, 2rem); margin: 0 0 .6rem; }
/* Short vermilion rule under each section title. */
.section-title::after { content: ""; display: block; width: 2.75rem; height: 3px; margin-top: .65rem; border-radius: 2px; background: var(--btn-bg); }
.section-lead { color: var(--muted); max-width: 46em; margin: 0 0 2.75rem; }

/* Hero */
.hero { position: relative; padding: 5.5rem 0 5rem; text-align: center; }
/* Ledger ruling: faint horizontal lines fading downward, like a blank form sheet. */
.hero::before {
  content: ""; position: absolute; inset: 0; pointer-events: none;
  background:
    radial-gradient(ellipse 70% 55% at 50% -5%, color-mix(in srgb, var(--accent) 9%, transparent), transparent),
    repeating-linear-gradient(to bottom, transparent 0, transparent 2.75rem, var(--line) 2.75rem, var(--line) calc(2.75rem + 1px));
  -webkit-mask-image: linear-gradient(to bottom, #000 55%, transparent);
  mask-image: linear-gradient(to bottom, #000 55%, transparent);
}
.hero > .wrap { position: relative; }
.hero h1 { font-size: clamp(2.5rem, 6vw, 4.5rem); line-height: 1.18; letter-spacing: -.02em; font-feature-settings: "palt"; text-wrap: balance; margin: 0; }
.hero h1 em { font-style: normal; color: var(--accent-text); }
.tagline { color: var(--muted); max-width: 640px; margin: 1.4rem auto 0; font-size: 1.05rem; }
.actions { display: flex; gap: 1.25rem; justify-content: center; align-items: center; flex-wrap: wrap; margin-top: 2.25rem; }
.btn { display: inline-block; padding: .75rem 1.6rem; border-radius: 999px; text-decoration: none; font-weight: 700; border: 1px solid var(--line); color: var(--text); transition: border-color .15s ease-out, background-color .15s ease-out; }
.btn:hover { text-decoration: none; border-color: var(--accent-text); }
.btn.primary { background: var(--btn-bg); color: var(--btn-text); border-color: transparent; }
.btn.primary:hover { background: var(--accent-text); }
.btn-link { color: var(--accent-text); font-weight: 700; text-underline-offset: 4px; }

/* Product stage: the extension UI over a host form. */
.stage { position: relative; max-width: 880px; margin: 3.25rem auto 0; text-align: left; }
.stage-body { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); gap: 1.25rem; align-items: start; }
.stage .mock { max-width: none; box-shadow: 0 18px 50px rgba(20, 22, 27, .16); }
.stage-float { position: absolute; top: -1.15rem; right: 3%; z-index: 2; width: max-content; }
.stage-float .mock { box-shadow: 0 12px 30px rgba(20, 22, 27, .28); }
@media (max-width: 860px) {
  .stage-float { position: static; margin: 0 0 1rem auto; }
  .stage-body { grid-template-columns: 1fr; }
}

/* One-off entrance. Runs once on load; `backwards` keeps the pre-animation
   frame identical to the from keyframe and the resting state is always fully
   visible. Skipped entirely for reduced-motion users. */
@media (prefers-reduced-motion: no-preference) {
  @keyframes rise { from { opacity: 0; transform: translateY(16px); } }
  .hero h1, .hero .tagline, .hero .actions, .hero .stage { animation: rise .65s cubic-bezier(.22, 1, .36, 1) backwards; }
  .hero .tagline { animation-delay: .08s; }
  .hero .actions { animation-delay: .16s; }
  .hero .stage { animation-delay: .26s; }
}

/* Editorial two-column list: rules instead of cards. */
.duo { display: grid; grid-template-columns: 1fr 1fr; gap: 0 3rem; }
.duo > section { border-top: 1px solid var(--line); padding: 1.35rem 0; }
.duo h3 { margin: 0 0 .4rem; font-size: 1rem; font-weight: 700; }
.duo p { margin: 0; color: var(--muted); }
@media (max-width: 760px) { .duo { grid-template-columns: 1fr; } }

/* Cards remain only where each item carries its own action (feedback). */
.grid { display: grid; gap: 1.25rem; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); }
.card { background: var(--card); border: 1px solid var(--line); border-radius: var(--radius); padding: 1.4rem; }
.card h3 { margin: 0 0 .5rem; font-size: 1rem; }
.card p { margin: 0; color: var(--muted); }

/* Numbered steps: the count is a real sequence; the seal tile marks it. */
.steps { counter-reset: step; list-style: none; padding: 0; margin: 0; display: grid; gap: 2rem; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); }
.steps li { counter-increment: step; }
.steps li::before { content: counter(step); display: inline-grid; place-items: center; width: 2.1rem; height: 2.1rem; border-radius: 50%; background: var(--btn-bg); color: var(--btn-text); font-weight: 700; margin-bottom: .8rem; }
.steps h3 { margin: 0 0 .4rem; font-size: 1rem; font-weight: 700; }
.steps p { margin: 0; color: var(--muted); }

/* Field coverage list with vermilion tick markers. */
.fieldlist { list-style: none; padding: 0; margin: 0; display: grid; grid-template-columns: 1fr 1fr; gap: 1.6rem 3rem; }
.fieldlist li { position: relative; padding-left: 1.15rem; }
.fieldlist li::before { content: ""; position: absolute; left: 0; top: .52em; width: .5rem; height: .5rem; border-radius: 1px; background: var(--btn-bg); }
.fieldlist h3 { margin: 0 0 .4rem; font-size: 1rem; font-weight: 700; }
.fieldlist p { margin: 0; color: var(--muted); }
@media (max-width: 760px) { .fieldlist { grid-template-columns: 1fr; } }

/* A single ruled panel for the provider rows. */
.panel { border: 1px solid var(--line); border-radius: var(--radius); background: var(--card); }
.panel > * { padding: 1.15rem 1.5rem; }
.panel > * + * { border-top: 1px solid var(--line); }
.panel .row { display: grid; grid-template-columns: 220px 1fr; gap: .2rem 1.5rem; }
.panel h3 { margin: 0; font-size: 1rem; font-weight: 700; }
.panel p { margin: 0; color: var(--muted); }
@media (max-width: 700px) { .panel .row { grid-template-columns: 1fr; } }

.showcase { display: grid; gap: 2rem; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); align-items: start; margin-top: 2.5rem; }
figure { margin: 0; }
figcaption { color: var(--muted); font-size: .9rem; margin-top: .6rem; text-align: center; }
.note { color: var(--muted); font-size: .9rem; text-align: center; margin-top: 1.5rem; }
.demo-gif { margin: 2rem 0 0; background: var(--code-bg); border: 1px solid var(--line); border-radius: var(--radius); overflow: hidden; }
.demo-gif img, .demo-gif video { display: block; width: 100%; height: auto; }
.demo-gif figcaption { padding: .5rem .75rem; }
.video { aspect-ratio: 16 / 9; margin: 2rem 0 0; background: var(--code-bg); border: 1px solid var(--line); border-radius: var(--radius); overflow: hidden; }
.video iframe { display: block; width: 100%; height: 100%; border: 0; }
/* Click-to-load facade: the link fills the 16:9 box so the whole area is a
   single keyboard- and screen-reader-operable target named by the video
   title. No thumbnail image is used, so nothing is fetched from YouTube
   before activation. */
.video-facade-link {
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: .9rem;
  width: 100%; height: 100%; padding: 1rem; text-decoration: none; color: var(--text);
}
.video-facade-link:hover { text-decoration: none; }
.video-facade-icon {
  position: relative; flex-shrink: 0; width: 72px; height: 72px; border-radius: 50%;
  background: var(--btn-bg);
}
.video-facade-icon::before {
  content: ""; position: absolute; left: 50%; top: 50%;
  transform: translate(-38%, -50%);
  width: 0; height: 0;
  border-left: 24px solid var(--btn-text);
  border-top: 15px solid transparent; border-bottom: 15px solid transparent;
}
.video-facade-link:hover .video-facade-icon { filter: brightness(1.1); }
.video-facade-title { font-weight: 700; text-align: center; }
.video-facade-link:hover .video-facade-title { text-decoration: underline; text-underline-offset: 3px; }

/* Install */
.install-steps { padding-left: 1.4rem; margin: 0; }
.install-steps li { margin: .35rem 0; }
.storelist { display: grid; gap: 1rem; margin-top: 1.75rem; }
.storelist p { display: flex; align-items: center; gap: .9rem; flex-wrap: wrap; margin: 0; }
.storelist .note { margin: 0; }

/* FAQ as ruled rows instead of boxes. */
details.faq { background: none; border: 0; border-top: 1px solid var(--line); border-radius: 0; padding: .95rem .2rem; margin-bottom: 0; }
details.faq:last-of-type { border-bottom: 1px solid var(--line); }
details.faq summary {
  /* Removes the default disclosure triangle; the custom marker is drawn with ::before. */
  list-style: none;
  display: flex;
  align-items: center;
  gap: .5em;
  cursor: pointer;
  font-weight: 700;
}
details.faq summary::-webkit-details-marker { display: none; }
details.faq summary::before {
  content: "";
  inline-size: 1em;
  block-size: 1em;
  flex-shrink: 0;
  background-color: currentColor;
  -webkit-mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M3 6l5 5 5-5' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") no-repeat center / contain;
  mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M3 6l5 5 5-5' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") no-repeat center / contain;
  /* Closed: point toward the inline end; one icon serves both states and both writing directions. */
  rotate: -90deg;
}
details.faq summary:dir(rtl)::before { rotate: 90deg; }
/* Rotate rather than swap icons, so the change can animate. */
details.faq[open] > summary::before { rotate: 0deg; }
@media (prefers-reduced-motion: no-preference) {
  details.faq summary::before { transition: rotate .2s; }
}
details.faq::details-content {
  /* Lets block-size transition to and from its intrinsic auto size. */
  interpolate-size: allow-keywords;
  overflow: clip;
  /* Keeps layout containment constant across states; otherwise content-visibility
     toggling it makes the transition jitter when the content has outward margins. */
  contain: layout;
}
details.faq:not([open])::details-content { block-size: 0; }
/* Only animate for users who have not asked for reduced motion. Without
   interpolate-size support the items open and close instantly (no fallback needed). */
@media (prefers-reduced-motion: no-preference) {
  details.faq::details-content {
    transition: block-size, content-visibility;
    transition-duration: .3s;
    transition-timing-function: ease-in-out;
    /* Defers content-visibility: hidden until the collapse finishes. */
    transition-behavior: allow-discrete;
  }
}
details.faq p { color: var(--muted); margin: .75rem 0 0; }
.narrow { max-width: 760px; margin: 0 auto; }

/* Screen mocks. They depict the extension UI over a host page, so they keep fixed colors in both themes. */
.mock { background: #fff; color: #1a1a1a; border: 1px solid #c8ccd4; border-radius: 10px; padding: 14px; width: 100%; max-width: 420px; text-align: left; font: 13px/1.5 system-ui, "Hiragino Sans", sans-serif; box-shadow: 0 10px 30px rgba(0,0,0,.25); }
.mock h4 { margin: 0 0 8px; font-size: 14px; }
.mock-bar { display: inline-flex; gap: 8px; align-items: center; background: #2457d6; color: #fff; padding: 8px 12px; border-radius: 6px; font-weight: 600; box-shadow: 0 2px 6px rgba(0,0,0,.25); }
.mock-badge { font-weight: 400; font-size: 11px; padding: 2px 6px; border-radius: 4px; background: rgba(255,255,255,.22); }
.mock ul { list-style: none; margin: 0 0 12px; padding: 0; }
.mock li { display: grid; grid-template-columns: 110px 1fr; gap: 2px 8px; padding: 6px 0; border-bottom: 1px solid #eceef2; }
.mock .k { color: #5a6270; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mock .ai { display: inline-block; margin-left: 6px; padding: 0 5px; font-size: 10px; color: #fff; background: #8a4fd6; border-radius: 3px; }
.mock .mock-actions { display: flex; justify-content: flex-end; gap: 8px; }
.mock .mock-btn { padding: 5px 12px; border-radius: 6px; border: 1px solid #c8ccd4; background: #f4f5f8; font: inherit; }
.mock .mock-btn.primary { background: #2457d6; border-color: #2457d6; color: #fff; }
.mock p { margin: 0 0 8px; }
.mock label { display: grid; gap: 2px; margin: 0 0 8px; font-size: 12px; color: #5a6270; }
.mock .field { border: 1px solid #c8ccd4; border-radius: 4px; padding: 5px 8px; min-height: 30px; color: #1a1a1a; background: #fff; }
.mock .field.empty { color: #9aa1ad; }
.mock .field.filled { background: #eef4ff; border-color: #2457d6; }
.mock-split { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }

/* Prose (guides) */
.prose { max-width: 760px; margin: 0 auto; padding: 3rem 1.5rem 4rem; }
.prose h1 { font-size: clamp(1.9rem, 3.5vw, 2.5rem); letter-spacing: -.01em; margin: 0 0 1rem; }
.prose h2 { margin: 2.75rem 0 .75rem; padding-top: 1.25rem; border-top: 1px solid var(--line); font-size: 1.5rem; }
.prose h3 { margin: 2rem 0 .5rem; font-size: 1.15rem; }
.prose p, .prose li { color: var(--text); }
.prose ul, .prose ol { padding-left: 1.4rem; }
.prose li { margin: .25rem 0; }
.prose code { background: var(--code-bg); border: 1px solid var(--line); border-radius: 4px; padding: .05rem .35rem; font-size: .92em; }
.prose .table-wrapper { overflow: auto; margin: 1.25rem 0; }
.prose table { border-collapse: collapse; width: 100%; }
.prose th, .prose td { border: 1px solid var(--line); padding: .5rem .75rem; text-align: left; vertical-align: top; }
.prose th { background: var(--bg-soft); }
.prose blockquote { margin: 1.25rem 0; padding: .25rem 1rem; border-left: 4px solid var(--accent); background: var(--bg-soft); }
.code { position: relative; margin: 1.25rem 0; }
.code pre { margin: 0; background: var(--code-bg); border: 1px solid var(--line); border-radius: 8px; padding: 1rem 4.5rem 1rem 1.1rem; overflow-x: auto; }
.code pre code { background: none; border: 0; padding: 0; font-size: .9rem; }
.copy { position: absolute; top: .5rem; right: .5rem; font: inherit; font-size: .8rem; padding: .15rem .6rem; min-inline-size: 24px; min-block-size: 24px; border-radius: 6px; border: 1px solid var(--line); background: var(--bg-soft); color: var(--text); cursor: pointer; }
.copy[data-copied] { background: var(--btn-bg); color: var(--btn-text); border-color: transparent; }
.copy[data-failed] { border-color: var(--accent-text); color: var(--accent-text); }
/* Copy feedback bubble. It is also the role="status" live region, so it is
   shown and hidden with opacity only: display:none / visibility:hidden would
   take it out of the accessibility tree and the text would not be announced.
   The text itself carries the outcome (not color alone). The fade is
   instantaneous under prefers-reduced-motion (see below). */
.code .tip { position: absolute; top: 2.4rem; right: .5rem; font-size: .8rem; padding: .15rem .6rem; border-radius: 6px; border: 1px solid var(--line); background: var(--bg-soft); color: var(--text); white-space: nowrap; opacity: 0; transition: opacity .15s ease-out; pointer-events: none; }
.code .tip:not(:empty) { opacity: 1; }
@media (prefers-reduced-motion: reduce) { .code .tip { transition: none; } }
.prose h2.guide-group { margin: 2.25rem 0 1rem; font-size: 1.25rem; }
.guide-group + .guide-list { margin-top: .75rem; }
.guide-list { display: grid; gap: 0; list-style: none; padding: 0; margin: 0 0 2.5rem; border-top: 1px solid var(--line); }
.guide-list a { display: block; padding: 1.05rem .25rem; border-bottom: 1px solid var(--line); text-decoration: none; color: var(--text); transition: background-color .15s ease-out; }
.guide-list a:hover { background: var(--bg-soft); }
.guide-list strong { display: block; font-weight: 700; }
.guide-list a:hover strong { color: var(--accent-text); }
.guide-list span { color: var(--muted); font-size: .9rem; }

footer { border-top: 1px solid var(--line); padding: 2.25rem 1.5rem 2.5rem; text-align: center; color: var(--muted); font-size: .9rem; }
footer p { margin: .25rem 0; }

@media (max-width: 640px) {
  .nav { padding: .5rem 1rem; }
  .nav nav { gap: .75rem; }
  .hero { padding: 3.5rem 0 3rem; }
  section.block { padding: 3.5rem 0; }
  .mock li { grid-template-columns: 90px 1fr; }
}
@media (prefers-reduced-motion: reduce) { html { scroll-behavior: auto; } }
.ui-note { margin-top: .75rem; }

/* Feedback */
.feedback-box { margin-top: 3rem; padding: 1.25rem 1.5rem; border: 1px solid var(--line); border-radius: var(--radius); background: var(--bg-soft); }
.feedback-box h2 { margin-top: 0; font-size: 1.15rem; }
.feedback-box p { margin: .5rem 0; }
```

- [ ] **Step 2: ビルドと検査を通す**

Run: `make site`
Expected: `built 32 pages` + `site check passed`。

- [ ] **Step 3: コミットする**

```bash
git add site/assets/site.css
git commit -m "feat(site): 帳票の紙×朱印のトークンと罫線構成を CSS に展開する"
```

### Task 4: 全検証(typecheck・site テスト・ビルド検査)

**Files:** なし(検証のみ)

- [ ] **Step 1: 型検査**

Run: `npx tsc -p site/tsconfig.json`
Expected: エラー 0 件。

- [ ] **Step 2: site テスト**

Run: `npx vitest run tests/site`
Expected: 全 PASS(Task 1 の pin を含む)。

- [ ] **Step 3: ビルド+サイト検査の再確認**

Run: `make site`
Expected: `built 32 pages` + `site check passed`。

- [ ] **Step 4: lint**

Run: `make lint`
Expected: 警告 0 件(landing.ts の import 整理漏れ等があれば修正)。

### Task 5: スクリーンショット検査と修正パス

**Files:** なし(検査と、見つかった崩れの CSS 修正)

- [ ] **Step 1: サーバーを起動する(未起動なら)**

Run: `make site-serve`(バックグラウンド)。`http://127.0.0.1:4173/` で配信される。

- [ ] **Step 2: スクリーンショットを撮る**

```bash
mkdir -p tmp/site-redesign
CHROME="$HOME/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell"
"$CHROME" --headless --disable-gpu --hide-scrollbars --window-size=1440,900 --screenshot=tmp/site-redesign/new-landing-ja-top.png http://127.0.0.1:4173/
"$CHROME" --headless --disable-gpu --hide-scrollbars --window-size=1440,9800 --screenshot=tmp/site-redesign/new-landing-ja-full.png http://127.0.0.1:4173/
"$CHROME" --headless --disable-gpu --hide-scrollbars --window-size=1440,9800 --screenshot=tmp/site-redesign/new-landing-en-full.png http://127.0.0.1:4173/en/
"$CHROME" --headless --disable-gpu --hide-scrollbars --window-size=1440,2400 --screenshot=tmp/site-redesign/new-guides.png http://127.0.0.1:4173/guides/
"$CHROME" --headless --disable-gpu --hide-scrollbars --window-size=1440,2400 --screenshot=tmp/site-redesign/new-guide-page.png http://127.0.0.1:4173/guides/getting-started/
"$CHROME" --headless --disable-gpu --hide-scrollbars --window-size=1440,1200 --screenshot=tmp/site-redesign/new-404.png http://127.0.0.1:4173/404.html
"$CHROME" --headless --disable-gpu --hide-scrollbars --window-size=390,844 --screenshot=tmp/site-redesign/new-landing-ja-mobile.png http://127.0.0.1:4173/
"$CHROME" --headless --disable-gpu --hide-scrollbars --window-size=390,3000 --screenshot=tmp/site-redesign/new-landing-ja-mobile-full.png http://127.0.0.1:4173/
# ダークモード: サイト出力のコピーで light を無効化し dark を常時有効にする
cp -R site-dist tmp/dark-check
sed -i '' -e 's/@media (prefers-color-scheme: light)/@media (prefers-color-scheme: no-light)/' -e 's/@media (prefers-color-scheme: dark)/@media all/' tmp/dark-check/assets/site.css
python3 -m http.server 4199 --directory tmp/dark-check &
sleep 1
"$CHROME" --headless --disable-gpu --hide-scrollbars --window-size=1440,9800 --screenshot=tmp/site-redesign/new-landing-ja-dark.png http://127.0.0.1:4199/
kill %1
```

- [ ] **Step 3: 画像を読んで次を点検し、問題を 1 パスで修正する**

点検項目:
- ナビが 1 行に収まり、ロゴ・リンク・言語切替が衝突していない
- ヒーロー: 見出しの大きさと改行、朱色の強調、主 CTA 1 つ+テキストリンク、罫線モチーフの見え方
- 製品ステージ: フォーム+プレビューの 2 カラム、浮遊ボタンの重なり、モバイルで縦積み+ボタン右寄せ
- `.duo` / `.fieldlist` / `.panel` / `.steps` の罫線と余白、日本語の行送り
- FAQ の罫線行、ガイド一覧の行リスト、prose・コードブロック・表
- モバイル 390px で横スクロール(overflow)が発生しない
- ダークモードでコントラストが保たれ、罫線とモチーフが不自然でない

修正は `site/assets/site.css` に限定し(構造の追加変更が必要なら設計書に反しない範囲で landing.ts も)、修正後 `make site` で再ビルドし、変更に関係した画面を再撮して確認する。

- [ ] **Step 4: コミットする(修正があった場合)**

```bash
git add site/assets/site.css site/lib/landing.ts
git commit -m "fix(site): スクリーンショット検査で見つかった崩れを直す"
```

### Task 6: PBI の実装記録と DoD を更新して締める

**Files:**
- Modify: `pbi/2026-12-02-292-feat-site-redesign.md`

- [ ] **Step 1: 実装記録を追記する**

変更したファイル、検証結果(`make site`、`npx tsc -p site/tsconfig.json`、`npx vitest run tests/site`、`make lint` の各結果)、スクリーンショット検査の実施範囲と指摘・修正内容、設計書からの逸脱の有無を「## 実装記録」として追記する。

- [ ] **Step 2: 受け入れ基準と Definition of Done のチェックを更新する**

実態に合わせて `- [ ]` を `- [x]` にする。未達が残る場合はその理由を実装記録に書く。

- [ ] **Step 3: コミットする**

```bash
git add pbi/2026-12-02-292-feat-site-redesign.md
git commit -m "docs(pbi): PBI-292 の実装記録と受け入れ結果を記す"
```

- [ ] **Step 4: 最終確認**

Run: `make site && npx vitest run tests/site`
Expected: 全緑。

---

## 自己レビュー(計画執筆後の確認)

- **spec 網羅**: 設計書の「含める」は Task 1(pin)〜Task 5(視覚検査)に対応。「含めない」(layout.ts・mocks.ts 等の無変更)は各タスクの Files に現れないことで保証。i18n 2 キー削除は Task 2。CSS 全書き直しは Task 3。スクリーンショット検査は Task 5。
- **プレースホルダ**: なし。landing.ts と site.css は全文を記載した。
- **型整合**: `Strings.hero` から `eyebrow` / `ctaFeedback` を削除した形が Task 2 の landing.ts・i18n と一致。`tests/site/landing.test.ts` が参照する他のフィールドは無変更。
