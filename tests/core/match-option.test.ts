import { describe, it, expect } from 'vitest';
import { matchOption } from '../../src/core/match-option';
import type { Category, SelectOption } from '../../src/core/types';

const opts = (texts: string[]): SelectOption[] =>
  texts.map((text, i) => ({ value: String(i), text }));

describe('matchOption', () => {
  it.each([
    ['prefecture', '東京都', ['大阪府', '東京都'], '東京都'],
    ['birthEra', '令和', ['平成', '令和'], '令和'],
    ['gender', '男性', ['女性', '男性'], '男性'],
    ['ageDecade', '20代', ['10代', '20代'], '20代'],
    ['birthYear', '1990', ['1989', '1990'], '1990'],
    ['birthMonth', '5', ['1', '5'], '5'],
    ['birthDay', '7', ['3', '7'], '7'],
    ['school', '都立日比谷高校', ['都立日比谷高校'], '都立日比谷高校'],
    ['schoolGrade', '小学3年', ['小学3年'], '小学3年'],
    ['juku', 'サンプル塾', ['サンプル塾'], 'サンプル塾'],
    ['city', '千代田区', ['千代田区', '中央区'], '千代田区'],
  ] as [Category, string, string[], string][])('resolves %s %s to %s', (category, raw, texts, expected) => {
    expect(matchOption(category, opts(texts), raw)?.text).toBe(expected);
  });

  it.each([
    ['prefecture', '火星都', ['東京都']],
    ['gender', '不明', ['男性', '女性']],
    ['ageDecade', '5歳', ['10代', '20代']],
    ['birthMonth', 'なし', ['1', '5']],
    ['schoolGrade', '小学6年生', ['小6']],
    ['juku', 'サンプル', ['サンプル塾']],
    ['email', 'a@b.c', ['a@b.c']],
    ['city', '千代区', ['千代田区']],
    ['city', '千代田', ['千代田区']],
  ] as [Category, string, string[]][])('returns null for %s %s', (category, raw, texts) => {
    expect(matchOption(category, opts(texts), raw)).toBeNull();
  });

  // Exact-match categories fold option text and the profile value through the
  // same view (optionText: NFKC + trim + whitespace collapse + case fold), so
  // width drift at the edges and case/width drift inside still resolve. The
  // fold never invents a match: an inserted space is a different string, and
  // a partial name stays unmatched.
  it.each([
    ['school', 'ＨＯＧＨｏｇｅ高校', ['hoghoge高校'], 'hoghoge高校'],
    ['juku', '  サンプル塾  ', ['サンプル塾'], 'サンプル塾'],
  ] as [Category, string, string[], string][])('folds notation drift for %s: %s → %s', (category, raw, texts, expected) => {
    expect(matchOption(category, opts(texts), raw)?.text).toBe(expected);
  });

  it.each([
    ['city', 'チヨダク', ['千代田区']],
    ['school', '日比谷', ['都立日比谷高校']],
    ['city', '千代田　区', ['千代田区']],
    ['city', '千代田区', ['千代田　区']],
  ] as [Category, string, string[]][])('keeps a partial or wider match unmatched for %s %s', (category, raw, texts) => {
    expect(matchOption(category, opts(texts), raw)).toBeNull();
  });

  // Full-width digits/letters fold to half-width (NFKC), so a page notation
  // like 千代田１丁目 vs profile 千代田1丁目 still matches.
  it('folds full/half width digits in option text and value', () => {
    const options = [
      { value: 'chiyoda-1', text: '千代田１丁目' },
      { value: 'chiyoda-2', text: '千代田2丁目' },
    ];
    expect(matchOption('city', options, '千代田1丁目')?.value).toBe('chiyoda-1');
    expect(matchOption('city', options, '千代田２丁目')?.value).toBe('chiyoda-2');
  });
});
