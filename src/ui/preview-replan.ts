import type { Address, PersonRole, Profile } from '../core/types';
import { createPreviewModel, hasRoleSelect, ROLE_SELECT_ROLES } from './preview-model';

// The preview's replan controls: the profile/address/role selects, their
// value sync after a replan, and the usage line. Extracted from preview.ts so
// the panel's row rendering, consent actions and result view change
// independently of the select wiring. The lock state still comes from the
// caller (busy or the apply transaction), so every select follows the same
// discipline as the buttons.

type PreviewModel = ReturnType<typeof createPreviewModel>;

export interface ReplanControlsOptions {
  profiles: Profile[];
  addresses: Address[];
  onProfileChange(id: string): void;
  onAddressChange(id: string): void;
  roleSelection?: { onChange(role: PersonRole, id: string): void };
}

export interface ReplanControls {
  // Re-renders the select values from the model. The only writer is setRows:
  // user edits already show in the element they touched, and every other
  // select follows the same replan the caller just applied.
  sync(): void;
  // Applies the panel lock to every select this section owns.
  setDisabled(disabled: boolean): void;
}

// 役割別選択欄の文言。選択欄の見出しと用途表示の両方がこれを使う。
// (The gate, the order, and the value derivation live in the model.)
const ROLE_CAPTIONS: Record<PersonRole, string> = {
  child: '児童用',
  guardian: '保護者用',
  self: '本人用',
};

// the caption-wrapped select seam. The profile and address selects
// share this implementation — a wrapping label with a span caption, so the
// visible text doubles as the accessible name (textContent only).
const renderSelect = (
  caption: string,
  items: ReadonlyArray<{ id: string; label: string }>,
  currentId: string,
  onChange: (id: string) => void,
  isLocked?: () => boolean,
): { label: HTMLLabelElement; select: HTMLSelectElement } => {
  const select = document.createElement('select');
  for (const item of items) {
    const o = document.createElement('option');
    o.value = item.id;
    o.textContent = item.label;
    o.selected = item.id === currentId;
    select.append(o);
  }
  select.addEventListener('change', () => {
    // Guarded on the lock state, not the disabled attribute: a programmatic
    // change dispatched mid-lock must not reach the recording path either.
    if (isLocked?.()) return;
    onChange(select.value);
  });
  const label = document.createElement('label');
  const captionSpan = document.createElement('span');
  captionSpan.textContent = caption;
  label.append(captionSpan, select);
  return { label, select };
};

export function createReplanControls(opts: {
  panel: HTMLElement;
  model: PreviewModel;
  options: ReplanControlsOptions;
  isLocked(): boolean;
}): ReplanControls {
  const { panel, model, options, isLocked } = opts;
  // 役割選択は行の再計画のたびに作り直さず値を合わせる。
  const roleSelects: { role: PersonRole; select: HTMLSelectElement }[] = [];
  let usage: HTMLParagraphElement | null = null;
  let profileSelectEl: HTMLSelectElement | null = null;
  let addressSelectEl: HTMLSelectElement | null = null;

  const syncUsage = (): void => {
    if (!usage) return;
    const labelOf = (role: PersonRole): string => {
      const id = roleSelects.find((s) => s.role === role)!.select.value;
      return options.profiles.find((p) => p.id === id)?.label || '選択中のプロファイル';
    };
    usage.textContent = `${ROLE_SELECT_ROLES.map((role) => `${labelOf(role)}を${ROLE_CAPTIONS[role]}に`).join('、')}つかいます`;
  };

  const sync = (): void => {
    const setIfKnown = (select: HTMLSelectElement, value: string): void => {
      // A value missing from the options leaves the element untouched instead
      // of blanking it: setting .value to an unknown id would show an empty select.
      if (value !== '' && [...select.options].some((o) => o.value === value)) {
        select.value = value;
      }
    };
    if (profileSelectEl && model.profileId) setIfKnown(profileSelectEl, model.profileId);
    if (addressSelectEl && model.addressId) setIfKnown(addressSelectEl, model.addressId);
    for (const { role, select } of roleSelects) {
      const current = model.roleProfileIds[role];
      if (current !== undefined) setIfKnown(select, current);
    }
    syncUsage();
  };

  // 役割別の選択欄と用途表示。選択欄の現在値はモデルが所有する (行の出自から
  // 導出済み)。用途表示は選択のたびに選択欄の値から作り直す。
  if (options.roleSelection && hasRoleSelect(model.rows, options.profiles)) {
    for (const role of ROLE_SELECT_ROLES) {
      const current = model.roleProfileIds[role] ?? options.profiles[0]!.id;
      const rendered = renderSelect(ROLE_CAPTIONS[role], options.profiles, current, (id) => {
        options.roleSelection!.onChange(role, id);
        syncUsage();
      }, isLocked);
      roleSelects.push({ role, select: rendered.select });
      panel.append(rendered.label);
    }
    usage = document.createElement('p');
    usage.className = 'usage';
    syncUsage();
    panel.append(usage);
  } else if (options.profiles.length > 1) {
    const profile = renderSelect('プロファイル', options.profiles, model.profileId, options.onProfileChange, isLocked);
    profileSelectEl = profile.select;
    panel.append(profile.label);
  }

  if (options.addresses.length > 1) {
    const address = renderSelect('住所', options.addresses, model.addressId, options.onAddressChange, isLocked);
    addressSelectEl = address.select;
    panel.append(address.label);
  }

  const selects = (): HTMLSelectElement[] => [
    ...(profileSelectEl ? [profileSelectEl] : []),
    ...(addressSelectEl ? [addressSelectEl] : []),
    ...roleSelects.map((s) => s.select),
  ];
  return {
    sync,
    setDisabled: (disabled) => {
      for (const select of selects()) select.disabled = disabled;
    },
  };
}
