import { GENDERS } from '../../core/genders';
import {
  OPTIONS_ADDRESS_FIELDS, OPTIONS_PROFILE_FIELDS, PREFECTURE_FIELD_LABEL,
} from '../../core/field-catalog';
import { PREFECTURES } from '../../core/prefectures';
import { EMPTY_ADDRESS, EMPTY_PROFILE, type Address, type Profile } from '../../core/types';
import { newId } from '../../storage';
import { ADDRESSES_SECTION_ID, PROFILES_SECTION_ID } from './nav';
import {
  actionButton, buildSelect, cardFieldset, el, isAtLimit, kanaHiraganaHint, labeled,
  MAX_ITEMS, renderCardFooter, textInput,
} from './dom';
import type { SideKind } from './save-side';

// The profile/address pages' rendering: card assembly and the select builders.
// Extracted from the options entrypoint so a page change and a boot/wiring
// change no longer edit the same file. The save and import entries arrive as
// callbacks (the entrypoint keeps state and storage), so this module never
// imports back into main.ts.

export interface CardPageDeps {
  rerender(): void;
  onSave(kind: SideKind): void;
  onImport(): void;
}

const OVERSEAS_FIELDS: { key: keyof Address; label: string; placeholder: string }[] = [
  { key: 'country', label: '国名（半角英数・任意）', placeholder: 'United States' },
  { key: 'address1', label: '建物名（半角英数・任意）', placeholder: '#123 Central Apartment' },
  { key: 'address2', label: '番地（半角英数・任意）', placeholder: '25-15 M.G.Peterson Ave' },
  { key: 'address3', label: '市（半角英数・任意）', placeholder: 'Long Island City' },
  { key: 'address4', label: '州・地域（半角英数・任意）', placeholder: 'NEW YORK' },
  { key: 'postalCode', label: '英語の郵便番号（半角英数・任意）', placeholder: '11375' },
];

export function prefectureSelect(value: string, onChange: (v: string) => void) {
  return buildSelect(onChange, ['', ...PREFECTURES].map((p) => ({
    value: p,
    text: p || '選択してください',
    selected: p === value,
  })));
}

export function genderSelect(value: string, onChange: (v: string) => void) {
  return buildSelect(onChange, ['', ...GENDERS].map((g) => ({
    value: g,
    text: g || '選択してください（任意）',
    selected: g === value,
  })));
}

export function ownerSelect(value: string, onChange: (v: string) => void, profiles: Pick<Profile, 'id' | 'label'>[]) {
  return buildSelect(onChange, [
    { value: '', text: '共通（どのプロファイルでも使う）', selected: value === '' },
    ...profiles.map((p, i) => ({
      value: p.id,
      text: p.label || `プロファイル ${i + 1}`,
      selected: p.id !== '' && p.id === value,
    })),
  ]);
}

// Card/button assembly lives in dom.ts (el-based single path); the select
// builders above stay thin wrappers over the generic buildSelect.
function buildLimitNote(message: string, atLimit: boolean): HTMLParagraphElement {
  return el('p', atLimit ? message : '');
}

function appendPlainField(
  set: HTMLElement,
  label: string,
  placeholder: string,
  value: string,
  onInput: (v: string) => void,
  type?: string,
): void {
  set.append(labeled(label, textInput(value, placeholder, onInput, type)));
}

function appendProfileField(
  set: HTMLElement,
  field: { key: keyof Profile; label: string; placeholder: string; type?: string },
  value: string,
  onInput: (v: string) => void,
): void {
  const isKana = field.key === 'lastNameKana' || field.key === 'firstNameKana';
  const hint = isKana ? el('p') : null;
  if (hint) hint.className = 'kana-preview';
  const syncHint = (v: string) => {
    if (hint) hint.textContent = v.trim() ? `ひらがな表示: ${kanaHiraganaHint(v)}` : '';
  };
  const input = textInput(value, field.placeholder, (v) => {
    onInput(v);
    syncHint(v);
  }, field.type);
  syncHint(value);
  set.append(labeled(field.label, input));
  if (hint) set.append(hint);
}

export function renderProfilePage(profiles: Profile[], deps: CardPageDeps): HTMLElement {
  const page = document.createElement('div');
  page.id = PROFILES_SECTION_ID;
  const heading = document.createElement('h2');
  heading.textContent = 'プロファイル';
  const cards = profiles.map((p, i) => {
    const set = cardFieldset(`プロファイル ${i + 1}`);
    appendPlainField(set, '名前（個人用・家族用など）', '個人用', p.label, (v) => { p.label = v; });
    for (const f of OPTIONS_PROFILE_FIELDS) {
      appendProfileField(set, f, p[f.key], (v) => { p[f.key] = v; });
    }
    set.append(labeled('性別（任意）', genderSelect(p.gender, (v) => { p.gender = v; })));
    const copy = actionButton('このプロファイルを複製', isAtLimit(profiles.length), () => {
      profiles.push({ ...p, id: newId(), label: `${p.label} のコピー` });
      deps.rerender();
    });
    // The last profile stays deletable like the last address: an empty list
    // renders only the add button, and saving with zero profiles is blocked
    // with a message until one is added back.
    const remove = actionButton('このプロファイルを削除', false, () => {
      profiles.splice(i, 1);
      deps.rerender();
    });
    set.append(copy, remove);
    return set;
  });
  const addProfile = actionButton('プロファイルを新規追加', isAtLimit(profiles.length), () => {
    profiles.push({ ...EMPTY_PROFILE, id: newId() });
    deps.rerender();
  });
  const limitNote = buildLimitNote(`プロファイルは${MAX_ITEMS}件まで登録できます`, isAtLimit(profiles.length));
  // Both pages share one footer generator: a wording or enabled
  // change inside renderCardFooter reaches both sides at once. The failure
  // notice wiring travels with onImport; the footer only places the buttons.
  const footer = renderCardFooter({
    onSave: () => { deps.onSave('profile'); },
    onImport: () => { deps.onImport(); },
  });
  page.append(heading, ...cards, addProfile, ...(limitNote.textContent ? [limitNote] : []), footer);
  return page;
}

export function renderAddressPage(addresses: Address[], profiles: Profile[], deps: CardPageDeps): HTMLElement {
  const page = document.createElement('div');
  page.id = ADDRESSES_SECTION_ID;
  const heading = document.createElement('h2');
  heading.textContent = '住所';
  const cards = addresses.map((a, i) => {
    const set = cardFieldset();
    set.append(labeled('使うプロファイル', ownerSelect(a.profileId, (v) => { a.profileId = v; }, profiles)));
    for (const f of OPTIONS_ADDRESS_FIELDS.slice(0, 2)) {
      appendPlainField(set, f.label, f.placeholder, a[f.key], (v) => { a[f.key] = v; });
    }
    set.append(labeled(PREFECTURE_FIELD_LABEL, prefectureSelect(a.prefecture, (v) => { a.prefecture = v; })));
    for (const f of OPTIONS_ADDRESS_FIELDS.slice(2)) {
      appendPlainField(set, f.label, f.placeholder, a[f.key], (v) => { a[f.key] = v; });
    }
    const overseasTitle = document.createElement('h3');
    overseasTitle.textContent = '英語住所（任意）';
    set.append(overseasTitle);
    for (const f of OVERSEAS_FIELDS) {
      appendPlainField(set, f.label, f.placeholder, a[f.key] ?? '', (v) => { a[f.key] = v; });
    }
    const remove = actionButton('この住所を削除', false, () => {
      addresses.splice(i, 1);
      deps.rerender();
    });
    set.append(remove);
    return set;
  });
  const add = actionButton('住所を追加', isAtLimit(addresses.length), () => {
    addresses.push({ ...EMPTY_ADDRESS, id: newId() });
    deps.rerender();
  });
  const limitNote = buildLimitNote(`住所は${MAX_ITEMS}件まで登録できます`, isAtLimit(addresses.length));
  const footer = renderCardFooter({
    onSave: () => { deps.onSave('address'); },
    onImport: () => { deps.onImport(); },
  });
  page.append(heading, ...cards, add, ...(limitNote.textContent ? [limitNote] : []), footer);
  return page;
}
