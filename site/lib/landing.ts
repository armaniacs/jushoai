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
