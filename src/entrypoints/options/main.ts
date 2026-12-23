import { makeSampleAddress, makeSampleProfile } from '../../core/sample-data';
import { EMPTY_ADDRESS, EMPTY_PROFILE } from '../../core/types';
import type { StoredData } from '../../core/types';
import { loadData, newId, saveData } from '../../storage';
import { applyImportDraft, applyImportToState } from '../../core/import-apply';
import { selectImportTargets } from '../../core/import-targets';
import { IMPORT_DRAFT_MESSAGE, type ImportDraftResponse } from '../../import-message';
import { sendToActiveTab } from '../../tab-send';
import { post } from './notice-center';
import { mountAiSection } from './ai-section';
import { mountAuditSection } from './audit-section';
import { mountExclusionSection } from './exclusion-section';
import { defaultTransferDeps, mountTransferSection } from './transfer-section';
import {
  ADDRESSES_SECTION_ID, applyActivePage, mountNav, onNavigate, setActivePage,
  PROFILES_SECTION_ID, AUDIT_SECTION_ID, EXCLUSION_SECTION_ID, MAPPING_SECTION_ID,
  setSectionCount, setSectionCounts,
} from './nav';
import { createGuideController } from './guide-controller';
import { SIDE_SPECS, saveBoth, saveSide } from './save-side';
import type { SideKind } from './save-side';
import { hasValidAddress, hasValidProfile } from './save-guide';
import { loadExcludedUrls } from '../../exclusions-store';
import { loadMappings } from '../../mapping-store';
import { AuditStore } from '../../ai/audit-log';
import { mountMappingSection } from './mapping-section';
import { renderAddressPage, renderProfilePage, type CardPageDeps } from './cards';
import { withTrialSample } from './trial-sample';

const app = document.getElementById('app')!;
let state: StoredData;

// Guide visibility has a single owner: the controller reads the
// dismissed flag and the active page itself, so callers only invoke sync().
const guideController = createGuideController(() => state, {
  onTrialBoth: () => { void onTrialSave(); },
  onTrialProfile: () => { void onTrialSaveSide('profile'); },
  onTrialAddress: () => { void onTrialSaveSide('address'); },
});

// The export/import section is mounted once like the audit and
// exclusion sections; render() re-appends the same holder so the section keeps
// its element (and its feedback) across the profile/address re-renders. The
// holder is a div: <main id="app"> already is the page's main element, and a
// main nested inside it is invalid HTML.
const transferHolder = document.createElement('div');
transferHolder.id = 'transfer-app';

async function onTrialSave(): Promise<void> {
  // Both sides are validated before anything is written, and memory commits
  // only on storage success (saveBoth): no pre-assignment, so a failed save
  // leaves the memory state untouched.
  const draft = withTrialSample(state, {
    profile: makeSampleProfile(),
    address: makeSampleAddress(),
  }, { profileId: newId(), addressId: newId() });
  await saveBoth(draft, {
    setState: (next) => { state = next; },
    saveData,
    ui: {
      showError: (messages) => post({ kind: 'errors', lines: messages }),
      showToast: (messages) => post({ kind: 'saved', lines: messages }),
      render,
    },
  });
}

// Single-side trials fill one side, then run that side's normal save
// (validation, storage discipline, and guide toasts stay in one place).
async function onTrialSaveSide(kind: SideKind): Promise<void> {
  state = withTrialSample(
    state,
    kind === 'profile' ? { profile: makeSampleProfile() } : { address: makeSampleAddress() },
    { profileId: newId(), addressId: newId() },
  );
  await onSaveSide(kind);
}

function render() {
  const rerender = () => render();
  // The pages own card assembly; this entrypoint supplies the save/import
  // entries so the modules never import back here.
  const cardDeps: CardPageDeps = {
    rerender,
    onSave: (kind) => { void onSaveSide(kind); },
    onImport: () => { void onImportDraft().catch(onImportFailed); },
  };
  const profilePage = renderProfilePage(state.profiles, cardDeps);
  const addressPage = renderAddressPage(state.addresses, state.profiles, cardDeps);
  guideController.sync();
  const title = document.createElement('h1');
  title.textContent = 'JushoAI 設定';

  app.replaceChildren(title, profilePage, addressPage, transferHolder);
  applyActivePage();
  // Count badges: the two sides this module owns, passed at boot
  // (reloadState renders) and on every render. The count is the registered
  // entries — the same validity the trial-mode guide decides on, so the blank
  // first-run cards are not registrations and (0) lines up with the guide
  // offering the trial.
  setSectionCounts({
    [PROFILES_SECTION_ID]: state.profiles.filter((p) => hasValidProfile([p])).length,
    [ADDRESSES_SECTION_ID]: state.addresses.filter((a) => hasValidAddress([a])).length,
  });
}

// ask the active tab's content script for the page draft, then run it
// through normalizeProfile/normalizeAddress + validate. Only the fields that
// pass become form values. The first card receives them when it is still
// blank (a new user's card); a card that already has values is never silently
// overwritten — the import creates a new card instead. Save stays a separate
// explicit step.
// Import failure display is shared by both pages: the two
// 取り込む buttons showed the same notice, so the catch body lives here.
function onImportFailed(): void {
  post({ kind: 'errors', lines: ['取り込みに失敗しました。フォームを開いているタブで実行してください。'] });
  render();
}

async function onImportDraft(): Promise<void> {
  const r = await sendToActiveTab<ImportDraftResponse>(IMPORT_DRAFT_MESSAGE);
  if (r.outcome === 'no-tab') {
    post({ kind: 'errors', lines: ['取り込み先のタブが見つかりません。フォームを開いているタブで実行してください。'] });
    render();
    return;
  }
  if (r.outcome === 'send-failed') {
    // sendMessage 拒否は呼び出し側の catch（onImportFailed）が握る区分のまま:
    // ここで throw して外側の .catch(onImportFailed) に渡す。
    throw new Error('tab unreachable');
  }
  const res = r.response;
  if (!res || !res.ok) {
    post({ kind: 'errors', lines: ['取り込めるフォームがありません。自動入力済みのフォームを開いてから実行してください。'] });
    render();
    return;
  }
  const targets = selectImportTargets(state.profiles, state.addresses, { profileId: newId(), addressId: newId() });
  const result = applyImportDraft(targets.target, targets.targetAddress, res.draft);
  if (result.taken === 0) {
    post({ kind: 'errors', lines: ['取り込める項目がありません。氏名・住所が入力済みのフォームで実行してください。'] });
    render();
    return;
  }
  const next = applyImportToState(state, targets, result);
  state.profiles = next.profiles;
  state.addresses = next.addresses;
  const lines = [
    `${result.taken}件を取り込みました。保存ボタンで確定します。`,
    ...(result.dropped > 0 ? [`${result.dropped}件は検証を通らず除外しました。`] : []),
  ];
  post({ kind: 'saved', lines });
  render();
}

function goSide(kind: SideKind): void {
  setActivePage(kind === 'profile' ? PROFILES_SECTION_ID : ADDRESSES_SECTION_ID);
}

async function onSaveSide(kind: SideKind) {
  await saveSide(SIDE_SPECS[kind], {
    getState: () => state,
    setState: (next) => { state = next; },
    loadData,
    saveData,
    ui: {
      showError: (messages, action) => post({ kind: 'errors', lines: messages, ...(action ? { action } : {}) }),
      showToast: (messages, action) => post({ kind: 'saved', lines: messages, ...(action ? { action } : {}) }),
      render,
      onTrial: () => { void onTrialSaveSide(kind); },
      goOther: () => { goSide(kind === 'profile' ? 'address' : 'profile'); },
    },
  });
}

// Read storage again and redraw. Used at boot and after an import rewrites
// storage behind the open page; unsaved card edits are discarded, like a
// manual reload.
async function reloadState(): Promise<void> {
  state = await loadData();
  if (state.profiles.length === 0) {
    state.profiles.push({ ...EMPTY_PROFILE, id: newId() });
  }
  if (state.addresses.length === 0) {
    state.addresses.push({ ...EMPTY_ADDRESS, id: newId(), label: '自宅' });
  }
  render();
}

// Boot and post-import re-reads must not swallow rejections:
// a failed first read used to leave a silently empty page, and a failed
// post-import re-read used to leave a stale 取り込みました. At boot state
// cannot come from storage, so the same empty cards reloadState would push
// are seeded and the failure surfaces as a notice.
const showReadFailure = (): void => {
  if (!state) {
    state = {
      profiles: [{ ...EMPTY_PROFILE, id: newId() }],
      addresses: [{ ...EMPTY_ADDRESS, id: newId(), label: '自宅' }],
    };
  }
  post({ kind: 'errors', lines: ['保存済みのデータを読み込めませんでした。ページを再読み込みしてください。'] });
  render();
};

void reloadState().catch(showReadFailure);

mountAiSection(document.getElementById('ai-app')!);
// Where JushoAI must not start is its own page: the list can grow, and the
// save button belongs with the list it saves.
mountExclusionSection(document.getElementById('exclusion-app')!);
// The taught correction layer is its own page: the list grows with each 教えた
// pair and the remove buttons belong with it.
mountMappingSection(document.getElementById('mapping-app')!);
// The audit log is its own page so it can grow without pushing the AI settings down.
const auditPage = document.createElement('div');
auditPage.id = AUDIT_SECTION_ID;
mountAuditSection(auditPage);
document.getElementById('audit-app')!.replaceChildren(auditPage);
// The transfer section lives at the bottom of the profile/address pages: the
// holder is created above and render() keeps re-appending it.
mountTransferSection(transferHolder, {
  ...defaultTransferDeps(),
  // An import writes storage behind the open page: re-read and redraw so the
  // cards show what was imported. The returned promise is awaited by the
  // transfer section, which shows the failure instead of leaving a stale
  // 取り込みました when the re-read rejects.
  onImported: async () => { await reloadState(); },
});
mountNav(document.getElementById('side')!);
// Guide sync rides the nav's own transition callback: setActivePage
// notifies this single registration after the page state and the visibility
// classes are updated, so the former order-dependent click/hashchange
// listeners are gone. render()'s own sync() stays for the float-guide
// restore on re-render.
onNavigate(() => guideController.sync());
// Count badges: one read per store this module does not own, so the
// badges exist before the sections report theirs. A failed read only skips
// its badge (the label stays bare) and never touches the save paths.
void loadExcludedUrls().then(
  (entries) => { setSectionCount(EXCLUSION_SECTION_ID, entries.length); },
  () => { /* A count that cannot be read renders no badge. */ },
);
void loadMappings().then(
  (entries) => { setSectionCount(MAPPING_SECTION_ID, entries.length); },
  () => { /* Same: the label stays bare on a failed read. */ },
);
void new AuditStore().list().then(
  (entries) => { setSectionCount(AUDIT_SECTION_ID, entries.length); },
  () => { /* Same: the label stays bare on a failed read. */ },
);
