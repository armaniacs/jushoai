import {
  ADDRESS_BLANK_KEYS, PROFILE_BLANK_KEYS, isPrefectureBlank, selectImportTargets,
} from '../../core/import-targets';
import type { Address, Profile, StoredData } from '../../core/types';

// The trial fill's pure application logic: merge the sample into the first
// card only. Extracted from the options entrypoint so the sample semantics and
// the page rendering change independently; the caller keeps validation and
// storage (saveBoth / onSaveSide).

// Trial fill is pure: blank-only application of the sample onto a
// card. The previous void-mutate version wrote into state directly; the
// caller now merges the returned card. The filled keys are the single-sourced
// BLANK_KEYS shared with the page import (import-targets.ts), plus the
// documented extras below. Unlike the import, a non-blank first card is
// filled in place, never forked: forking would leave the old invalid card
// behind and the trial validation could never pass.
// prefecture注記: prefecture が空判定に入るかは型で選ぶ。trial は
// 下の applyTrialSampleToAddress で単欄ヘルパー isPrefectureBlank を直接呼び、
// import は selectImportTargets で false を渡す。仕様統一までは現状維持する
// (推測で統一しない)。
export function applyTrialSampleToProfile(base: Profile, sample: Omit<Profile, 'id'>): Profile {
  const next = { ...base };
  for (const key of PROFILE_BLANK_KEYS) {
    if ((next[key] ?? '').trim() === '' && (sample[key] ?? '') !== '') {
      next[key] = sample[key];
    }
  }
  // label/gender は BLANK_KEYS外(id/label/genderは表示行でないため)。trial
  // sample は label/gender を持つので、従来どおり空欄のみ埋める。
  if (next.label.trim() === '' && sample.label !== '') next.label = sample.label;
  if (next.gender.trim() === '' && sample.gender !== '') next.gender = sample.gender;
  return next;
}

export function applyTrialSampleToAddress(base: Address, sample: Omit<Address, 'id' | 'profileId'>): Address {
  const next = { ...base };
  for (const key of ADDRESS_BLANK_KEYS) {
    if ((next[key] ?? '').trim() === '' && (sample[key] ?? '') !== '') {
      next[key] = sample[key];
    }
  }
  // trial は prefecture を空判定に含める (isBlankAddress の { includePrefecture: true }
  // の選択に対応)。ADDRESS_BLANK_KEYS 外の prefecture 単欄だけを見るため、
  // 単欄ヘルパーを直接呼び、素カード合成はしない (EMPTY_ADDRESS の既定値に依存しない)。
  // 仕様統一は別 PBI の範囲であり、ここでは分岐の所在を型に移すだけ。
  const prefectureBlank = isPrefectureBlank(next.prefecture);
  if (prefectureBlank && sample.prefecture !== '') next.prefecture = sample.prefecture;
  if (next.label.trim() === '') next.label = '自宅';
  return next;
}

// Head fill shared by both sides: the sample is applied to the
// first card only. An empty list keeps exactly the one built card (the fresh
// selectImportTargets target) and a non-empty list repairs the first card in
// place, keeping the rest untouched — a prepend without the length check would
// add a second card on a zero-count recovery.
function withFilledHead<T, S>(
  list: T[],
  base: T,
  sample: S | undefined,
  apply: (base: T, sample: S) => T,
): T[] {
  if (sample === undefined) {
    return list;
  }
  const filled = apply(base, sample);
  return list.length === 0 ? [filled] : [filled, ...list.slice(1)];
}

// Trial application: one function applies the sample to the profile
// side, the address side, or both — which side is the `sample` argument, not a
// third copy of the selectImportTargets -> blank check -> apply -> head swap.
// The blank flags and the fresh-card construction (EMPTY + new id + default
// label) stay the page import's own, and the per-key fill stays in
// the applyTrialSampleTo* helpers above: the first card is repaired in place,
// never forked. The sample itself is not validated here — the save side
// (saveBoth/onSaveSide) owns validation.
export function withTrialSample(
  current: StoredData,
  sample: { profile?: Omit<Profile, 'id'>; address?: Omit<Address, 'id' | 'profileId'> },
  ids: { profileId: string; addressId: string },
): StoredData {
  const targets = selectImportTargets(current.profiles, current.addresses, ids);
  return {
    profiles: withFilledHead(
      current.profiles,
      targets.blankProfile ? targets.target : current.profiles[0]!,
      sample.profile,
      applyTrialSampleToProfile,
    ),
    addresses: withFilledHead(
      current.addresses,
      targets.blankAddress ? targets.targetAddress : current.addresses[0]!,
      sample.address,
      applyTrialSampleToAddress,
    ),
  };
}
