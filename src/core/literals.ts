import { unifyDashes } from './dashes';

// Const-array membership with literal narrowing. Replaces the `as readonly
// string[]` + typeof preamble repeated at every vocabulary check, so a new
// literal stays covered by the type system instead of by convention.
export function includesLiteral<T extends readonly string[]>(list: T, value: unknown): value is T[number] {
  return typeof value === 'string' && (list as readonly string[]).includes(value);
}

// NFKC case-folding shared by the rule matchers (classify-rules) and the kana
// module, so the two never drift on normalization.
// WHY clean lives beside norm: the matchers kept the identical NFKC+trim as a
// private copy each (genders.clean, prefectures.strip, profile.romaji/half,
// and inline normalize('NFKC').trim() across eras), so the two-pillar
// contract lived in five files. Promoting clean next to norm makes the split
// visible in one file
// and stops the per-file copies: norm (case-fold, no trim) owns rule matching;
// clean (NFKC+trim, case kept) owns option/profile value canonicalization.
// Never merge the two: a toLowerCase in clean breaks romaji/email case, and a
// trim in norm shifts rule-matching signal (normalize-parity.test.ts pins both).
// dash kinds fold through unifyDashes (dashes.ts, shared with the
// zip/tel formatting) after NFKC: NFKC folds only U+FF0D, so the typographic
// hyphens (U+2010/2013/2014/2015) survived and dash-kind-only variants of the
// same word (e-mail / e–mail) classified differently. U+2212 stays out of the
// fold (numeric meaning) and values are never folded — clean stays untouched.
export const norm = (s: string): string => unifyDashes(s.normalize('NFKC')).toLowerCase();

// Trim-bearing value canonicalization (NFKC + trim, case preserved) shared by
// eras/genders/prefectures/profile. It must not absorb norm's toLowerCase, and
// norm must not absorb this trim; the two pillars stay separate on purpose.
export const clean = (s: string): string => s.normalize('NFKC').trim();

// Option-text folding for select matching: NFKC + trim +
// whitespace collapse (U+3000 folds to a single half-width space, runs squeeze
// to one) + case fold, so full/half width, spacing, and case-only notation
// drift (表記ゆれ) between a profile value and a page's option text still
// matches. Matching-only on purpose: values keep clean's case (romaji/email),
// and rule matching keeps norm's untrimmed view — three views, three jobs.
export const optionText = (s: string): string => clean(s).replace(/\s+/g, ' ').toLowerCase();

// text→category入口の段階別正規化契約（第1段階 normalize）。
// 1欄の各raw文字列はここで1回だけnormされ、後段（DISPATCH・sources・
// wantsKana・resolveKana）はこのビューを使い回し、再normしない。rawの切り方
// と結合順はclassifyFieldの従来どおり（6源泉）のため、意味論は不変。
// nearbyはlegendTextとして1回だけnormされ、KanaNorm.nearbyと同一物になる。
export interface FieldNormViews {
  /** norm([name, htmlId, label, placeholder]) — DISPATCHのownText。 */
  readonly ownText: string;
  /** norm(nearby) — DISPATCHのlegendText／KanaNorm.nearbyと同一物。 */
  readonly legendText: string;
  /** norm(`${name} ${htmlId}`) — 0.8源泉（name/id）。 */
  readonly nameId: string;
  /** norm(`${label} ${placeholder}`) — 0.7源泉（label/placeholder）。 */
  readonly labelPlaceholder: string;
  /** norm(placeholder) — KanaNorm.placeholderと同一物。 */
  readonly placeholder: string;
  /** norm([name, htmlId, label]) — KanaNorm.nameIdLabelと同一物。 */
  readonly nameIdLabel: string;
  /** `${ownText} ${legendText}` — 派生結合のみ（norm追加なし）。 */
  readonly overseasCtx: string;
}

// 同一メタのビューを使い回すための棚。classifyField が作ったビューを
// 役割判定がそのまま触るため、欄ごとの norm 回数は1回分に保たれる。
// 同一性の担保はオブジェクト同一性で、値は作り直さないため判定結果は不変。
const normViewCache = new WeakMap<object, FieldNormViews>();

/** 欄メタのraw文字列から正規化ビューを一段で組み立てる（各rawちょうど1回）。 */
export function buildFieldNormViews(m: {
  name: string;
  htmlId: string;
  label: string;
  placeholder: string;
  nearby: string;
}): FieldNormViews {
  const cached = normViewCache.get(m);
  if (cached !== undefined) return cached;
  const ownText = norm([m.name, m.htmlId, m.label, m.placeholder].join(' '));
  const legendText = norm(m.nearby);
  const views: FieldNormViews = {
    ownText,
    legendText,
    nameId: norm(`${m.name} ${m.htmlId}`),
    labelPlaceholder: norm(`${m.label} ${m.placeholder}`),
    placeholder: norm(m.placeholder),
    nameIdLabel: norm([m.name, m.htmlId, m.label].join(' ')),
    overseasCtx: `${ownText} ${legendText}`,
  };
  normViewCache.set(m, views);
  return views;
}
