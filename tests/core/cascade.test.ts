import { describe, it, expect } from 'vitest';
import { findCascadeChains, isPlaceholderOnlySelect, isSpecialCascadeOption } from '../../src/core/cascade';
import { matchOption } from '../../src/core/match-option';
import type { Classification, Item, SelectOption } from '../../src/core/types';
import { makeMeta } from '../helpers';

const cls = (category: string): Classification =>
  ({ category, confidence: 0.9, source: 'rule' }) as Classification;

const select = (id: string, category: string, texts: string[], valueAttr = false): Item => ({
  meta: makeMeta({
    id,
    tag: 'select',
    options: texts.map((t, i) => ({ value: valueAttr ? `v${i}` : t, text: t })),
  }),
  cls: cls(category),
});

const input = (id: string, category: string): Item => ({
  meta: makeMeta({ id, tag: 'input' }),
  cls: cls(category),
});

const PLACEHOLDER = ['選んでください'];

describe('findCascadeChains', () => {
  it('groups a populated head and its consecutive placeholder children in scan order', () => {
    const items = [
      select('head', 'prefecture', ['選んでください', '茨城県', '東京都']),
      select('child', 'city', PLACEHOLDER),
      select('grand', 'school', PLACEHOLDER),
    ];
    const steps = findCascadeChains(items);
    expect(steps.get('head')).toEqual({ group: 0, of: null });
    expect(steps.get('child')).toEqual({ group: 0, of: 'head' });
    expect(steps.get('grand')).toEqual({ group: 0, of: 'child' });
  });

  it('breaks the chain on a non-select field', () => {
    const items = [
      select('head', 'prefecture', ['選んでください', '東京都']),
      input('text', 'lastName'),
      select('child', 'city', PLACEHOLDER),
    ];
    const steps = findCascadeChains(items);
    expect(steps.get('head')).toEqual({ group: 0, of: null });
    expect(steps.has('child')).toBe(false);
  });

  it('breaks the chain on a select outside the cascade vocabulary', () => {
    const items = [
      select('head', 'prefecture', ['選んでください', '東京都']),
      select('gender', 'gender', ['男性', '女性']),
      select('child', 'city', PLACEHOLDER),
    ];
    const steps = findCascadeChains(items);
    expect(steps.has('gender')).toBe(false);
    expect(steps.has('child')).toBe(false);
  });

  it('breaks the chain on a disabled or readonly select', () => {
    const disabled = select('child', 'city', PLACEHOLDER);
    (disabled.meta as { disabled?: boolean }).disabled = true;
    const items = [select('head', 'prefecture', ['選んでください', '東京都']), disabled];
    const steps = findCascadeChains(items);
    expect(steps.has('child')).toBe(false);
  });

  it('starts a new group when a populated cascade select follows a chain', () => {
    const items = [
      select('head1', 'prefecture', ['選んでください', '東京都']),
      select('child1', 'city', PLACEHOLDER),
      select('head2', 'prefecture', ['選んでください', '埼玉県']),
      select('child2', 'city', PLACEHOLDER),
    ];
    const steps = findCascadeChains(items);
    expect(steps.get('head1')).toEqual({ group: 0, of: null });
    expect(steps.get('child1')).toEqual({ group: 0, of: 'head1' });
    expect(steps.get('head2')).toEqual({ group: 1, of: null });
    expect(steps.get('child2')).toEqual({ group: 1, of: 'head2' });
  });

  it('never starts a chain on placeholder-only selects (no populated head)', () => {
    const items = [
      select('a', 'city', PLACEHOLDER),
      select('b', 'school', PLACEHOLDER),
    ];
    expect(findCascadeChains(items).size).toBe(0);
  });

  it('keeps a populated head without children as a harmless single step', () => {
    const items = [select('lone', 'prefecture', ['選んでください', '東京都'])];
    const steps = findCascadeChains(items);
    expect(steps.get('lone')).toEqual({ group: 0, of: null });
  });

  it('lets a non-cascade category end one chain and a later populated select start another', () => {
    const items = [
      select('head', 'prefecture', ['選んでください', '東京都']),
      select('other', 'birthMonth', ['1', '2', '3']),
      select('head2', 'prefecture', ['選んでください', '千葉県']),
      select('child', 'school', PLACEHOLDER),
    ];
    const steps = findCascadeChains(items);
    expect(steps.get('head')).toEqual({ group: 0, of: null });
    expect(steps.has('other')).toBe(false);
    expect(steps.get('head2')).toEqual({ group: 1, of: null });
    expect(steps.get('child')).toEqual({ group: 1, of: 'head2' });
  });
});

describe('isPlaceholderOnlySelect', () => {
  it('is true for a select with only the placeholder and false otherwise', () => {
    expect(isPlaceholderOnlySelect(select('a', 'city', PLACEHOLDER).meta)).toBe(true);
    expect(isPlaceholderOnlySelect(select('b', 'city', ['選んでください', '千代田区']).meta)).toBe(false);
    expect(isPlaceholderOnlySelect(input('c', 'city').meta)).toBe(false);
  });
});

describe('isSpecialCascadeOption', () => {
  // The adachi fixture's real head options: the overseas and manual-entry
  // codes must never be machine-chosen.
  const adachiHead: SelectOption[] = [
    { value: '選んでください', text: '選んでください' },
    { value: '東京都', text: '東京都' },
    { value: '海外（日本人学校・在外教育施設）', text: '海外（日本人学校・在外教育施設）' },
    { value: 'その他（２段目も選択してください）', text: 'その他（２段目も選択してください）' },
  ];

  it('flags the overseas and manual-entry options by text or value', () => {
    expect(isSpecialCascadeOption(adachiHead[2]!)).toBe(true);
    expect(isSpecialCascadeOption(adachiHead[3]!)).toBe(true);
    expect(isSpecialCascadeOption({ value: '48', text: '海外' })).toBe(true);
    expect(isSpecialCascadeOption({ value: 'その他', text: '99' })).toBe(true);
    // Half-width notation drift folds the same way.
    expect(isSpecialCascadeOption({ value: 'x', text: '海外(日本人学校)' })).toBe(true);
  });

  it('keeps normal options fillable', () => {
    for (const o of adachiHead.slice(0, 2)) expect(isSpecialCascadeOption(o)).toBe(false);
    expect(isSpecialCascadeOption({ value: '13', text: '東京都' })).toBe(false);
    // Other prefectures whose names merely contain similar characters.
    expect(isSpecialCascadeOption({ value: '大阪府', text: '大阪府' })).toBe(false);
  });

  it('still resolves the real prefecture past the excluded codes', () => {
    const candidates = adachiHead.filter((o) => !isSpecialCascadeOption(o));
    expect(matchOption('prefecture', candidates, '東京都')?.value).toBe('東京都');
    expect(matchOption('prefecture', candidates, '茨城県')).toBeNull();
  });
});
