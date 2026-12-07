import type { PlanStatus } from '../core/planner';
import type { Address, PersonRole, Profile } from '../core/types';
import { fillResultLabel, type FillSummary } from '../dom/fill-plan';
import { isMeasurable } from '../dom/geometry';
import { OVERLAY_CSS } from './overlay';
import { undoChipResultText } from './undo-chip';
import { mountPanel, type PanelHandle } from './panel';

// one opt-in candidate on a row (abbreviation, zip/kana dictionary assist). Rendered as an opt-in checkbox (unchecked =
// not injected); the checked field ids travel to the apply callback, which
// promotes them into the fill plan through the single approval seam.
export interface PreviewRowCandidate {
  // The kind picks the checkbox wording: 'abbrev' renders 略記して入れる,
  // 'assist' renders 補助候補を入れる.
  kind: 'abbrev' | 'assist';
  // The candidate value itself. Owned by the plan; the display already shows
  // it (raw → abbreviated, 候補: assist).
  text: string;
}

export interface PreviewRow {
  label: string;
  display: string;
  status: PlanStatus;
  source: 'rule' | 'llm';
  // The field this row fills. Rides the row only when opt-in candidates do,
  // so the fix entry and the approval set share the same presence check.
  fieldId?: string;
  // the row's opt-in candidates (abbrev, assist) —
  // one checkbox each through a single block, instead of the twin blocks.
  candidates?: PreviewRowCandidate[];
  // marks the collapsed-summary row (前回と同じ) as synthetic — not a
  // field, but an entry that states the hidden rows will fill as approved. It
  // counts toward the apply button's state on purpose: those rows will fill,
  // so the shortened preview stays usable when the visible rows are warnings.
  synthetic?: true;
  // 行の出どころ(役割別計画のときだけ載る): the row's person role and the id of
  // the profile actually used for the value. The preview labels the per-role
  // usage; unset roles ride the default profile's id.
  role?: PersonRole;
  profileId?: string;
}

export interface PreviewOptions {
  rows: PreviewRow[];
  addresses: Address[];
  selectedAddressId: string;
  onAddressChange(id: string): void;
  profiles: Profile[];
  selectedProfileId: string;
  onProfileChange(id: string): void;
  // 役割別の選択(任意)。児童と保護者の両方の行がありプロファイルが2件以上の
  // ときだけ(hasRoleSelect の gate)、児童用・保護者用の2つの選択欄と用途表示を
  // 出す。切替えで行が変わるので、onChange の先で setRows すること。
  roleSelection?: {
    onChange(role: PersonRole, id: string): void;
  };
  // the second argument carries the abbreviation approvals — the
  // field ids whose candidate the user explicitly checked in the preview.
  onApply(sendFeedback: boolean, approvedAbbrevs: ReadonlySet<string>): void;
  onCancel(): void;
  onReanalyze?(): void | Promise<void>;
  // the preview's 分類を直す entry. The first argument is the field id,
  // the second the row label the chooser shows.
  onFix?(fieldId: string, label: string): void | Promise<void>;
  // the shortened preview's expand entry. Renders the 前回と同じ rows
  // that the diff collapsed.
  onExpandAll?(): void;
}

export interface PreviewHandle {
  setRows(rows: PreviewRow[]): void;
  setAddressId(id: string): void;
  // Post-apply result mode: replaces the panel content with the
  // countable breakdown and a one-click report button. Used instead of
  // close() when the apply was partial or when the undo history exists;
  // the undo option renders the 元に戻す button.
  showResult(summary: FillSummary, onReport: () => void, undo?: { count: number; onUndo(): void }): void;
  // Post-undo confirmation: replaces the result content with the
  // restored/skipped counts and the close button only.
  showUndoResult(restored: number, skipped: number): void;
  // While the apply transaction is pending the panel must stay open — the
  // result (and the undo history it exposes) can only render here. The view
  // locks its buttons, announces the wait through the live region, and vetoes
  // every close attempt (Escape and programmatic) until the wait ends.
  setApplying(v: boolean): void;
  close(): void;
  // Center of the apply button in viewport coordinates, or null when it has
  // no box (hidden). The consent gate reads this through the handle because
  // the button lives inside the closed shadow root.
  getApplyPoint(): { x: number; y: number } | null;
  // The host element carrying this panel. The page holds several JushoAI
  // hosts (form button, panel), so the gate must aim at this one rather than
  // the first [data-jushoai] node in the document.
  getHost(): Element;
}

const STATUS_NOTE: Record<PlanStatus, string> = {
  ok: '',
  filled: '入力済みのため上書きしません',
  'warn-maxlength': '文字数を超えるため入力しません',
  // maxlength 超過（文字数）と混ざらない文言。同じ warn 行の調子に寄せる。
  'warn-pattern': '欄のパターンと合わないため入力しません',
  'warn-no-option': '一致する選択肢がないため入力しません',
  'warn-no-value': 'プロファイルに値がないため入力しません',
  // The wait row of a parent-child select. Not a failure row, so it
  // renders muted.
  'cascade-wait': '親の選択後に選択肢が生成され次第、選択します',
};

const CSS = `
  select { width: 100%; margin-bottom: 8px; padding: 4px; font: inherit; }
  ul { list-style: none; margin: 0 0 12px; padding: 0; }
  li { display: grid; grid-template-columns: 110px 1fr; gap: 2px 8px; padding: 6px 0;
    border-bottom: 1px solid var(--jushoai-divider); }
  .label { color: var(--jushoai-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .value { word-break: break-all; }
  .note { grid-column: 2; font-size: 11px; color: var(--jushoai-danger); }
  .note.muted { color: var(--jushoai-muted); }
  .abbrev { grid-column: 2; display: inline-flex; align-items: center; gap: 4px;
    font-size: 11px; color: var(--jushoai-muted); cursor: pointer; }
  .abbrev input { margin: 0; }
  .ai { display: inline-block; margin-left: 6px; padding: 0 5px; font-size: 10px; color: var(--jushoai-ai-fg);
    background: var(--jushoai-ai-bg); border-radius: 3px; }
  .empty { color: var(--jushoai-muted); margin: 0 0 12px; }
  .actions .reanalyze { margin-right: auto; }
  .fix { grid-column: 2; justify-self: start; margin-top: 2px; padding: 1px 6px;
    font-size: 10px; color: var(--jushoai-muted); background: var(--jushoai-chip-bg); border: 1px solid var(--jushoai-chip-border);
    border-radius: 4px; cursor: pointer; }
  .feedback { display: inline-flex; align-items: center; gap: 4px; font-size: 12px;
    color: var(--jushoai-muted); cursor: pointer; }
  .feedback input { margin: 0; }
  .usage { margin: 0 0 8px; font-size: 11px; color: var(--jushoai-muted); }
  button:disabled { opacity: .5; cursor: default; }
  select:disabled { opacity: .5; cursor: default; }
`;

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

// The opt-in checkbox copy per candidate kind (略記, 補助).
const CANDIDATE_TEXT: Record<PreviewRowCandidate['kind'], string> = {
  abbrev: '略記して入れる',
  assist: '補助候補を入れる',
};

// 役割別選択欄の文言。選択欄の見出しと用途表示の両方がこれを使う。
const ROLE_CAPTIONS: Record<PersonRole, string> = {
  child: '児童用',
  guardian: '保護者用',
  self: '本人用',
};
// 役割別選択欄に出す役割(並び順どおり)。
const ROLE_SELECT_ROLES: readonly PersonRole[] = ['child', 'guardian'];

// 役割別の選択欄を出す条件(単一の編集点)。児童と保護者の両方の行があり、
// プロファイルが2件以上のときだけ2択 UI にする。単一プロファイルや役割が
// 1種のフォームでは従来どおりの1つの選択欄のまま。役割を増やすときはこの
// 関数と ROLE_SELECT_ROLES・ROLE_CAPTIONS だけ直す。束ねキーは行の role で、
// 見出し文言には寄らない。
export const hasRoleSelect = (rows: readonly PreviewRow[], profiles: readonly Profile[]): boolean =>
  profiles.length >= 2
  && ROLE_SELECT_ROLES.every((role) => rows.some((r) => r.role === role));

// the caller side of the row seam. Approval bookkeeping (the apply
// callback reads the checked boxes back) and the fix entry live with setRows;
// the DOM assembly lives in renderRow.
interface RenderRowCallbacks {
  // the 分類を直す entry. The chooser (and the remember step) live
  // with the onFix handler in the caller.
  onFix?: (fieldId: string, label: string) => void;
  // The panel lock state both row listeners guard on. Read at event time
  // (not captured at render): setRows re-creates rows mid-wait and every
  // render path ends in syncButtons, so a row born locked must refuse
  // programmatic events the same way a row locked later does.
  isLocked: () => boolean;
  // Collects an opt-in candidate checkbox into the approval bookkeeping.
  addCandidate(id: string, box: HTMLInputElement): void;
  // Collects the row's fix button so the lock set can disable it in the
  // apply-wait and reanalysis windows.
  addFix(button: HTMLButtonElement): void;
  // Re-syncs the apply button after a toggle: an approved candidate unlocks
  // apply even when no plain ok row does.
  onCandidateToggle(): void;
}

const renderRow = (r: PreviewRow, callbacks: RenderRowCallbacks): HTMLLIElement => {
  const li = document.createElement('li');
  const label = document.createElement('span');
  label.className = 'label';
  label.textContent = r.label;
  const value = document.createElement('span');
  value.className = 'value';
  value.textContent = r.display;
  if (r.source === 'llm') {
    const ai = document.createElement('span');
    ai.className = 'ai';
    ai.textContent = 'AI判定';
    value.append(ai);
  }
  li.append(label, value);
  const { fieldId, candidates } = r;
  // レビュー指摘: the status note and its opt-in candidates agree — checking a
  // candidate flips the red「入力しません」note to muted (the row IS about to
  // be entered), unchecking restores it.
  let note: HTMLSpanElement | null = null;
  if (STATUS_NOTE[r.status]) {
    note = document.createElement('span');
    // the wait row is not a failure: it rides the muted note style like the
    // already-filled row, so the preview reads it as a plan, not an error.
    const muted = r.status === 'filled' || r.status === 'cascade-wait';
    note.className = muted ? 'note muted' : 'note';
    note.textContent = STATUS_NOTE[r.status];
    li.append(note);
  }
  // one checkbox per candidate through this single block — the twin
  // abbrev/assist blocks are gone. A candidate rides a row only with its
  // field id, so the approval is always collectible.
  if (fieldId && candidates) {
    for (const c of candidates) {
      const wrap = document.createElement('label');
      wrap.className = 'abbrev';
      const box = document.createElement('input');
      box.type = 'checkbox';
      const text = document.createElement('span');
      text.textContent = CANDIDATE_TEXT[c.kind];
      wrap.append(box, text);
      box.addEventListener('change', () => {
        // Same guard as the selects: a programmatic toggle dispatched
        // mid-lock must not reach the approval bookkeeping either.
        if (callbacks.isLocked()) return;
        if (note) note.className = box.checked ? 'note muted' : 'note';
        callbacks.onCandidateToggle();
      });
      callbacks.addCandidate(fieldId, box);
      li.append(wrap);
    }
  }
  // the 分類を直す entry, one per row with a field id.
  if (fieldId && callbacks.onFix) {
    const onFix = callbacks.onFix;
    const fix = document.createElement('button');
    fix.type = 'button';
    fix.className = 'fix';
    fix.textContent = '直す';
    fix.setAttribute('aria-label', `${r.label} の分類を直す`);
    fix.addEventListener('click', () => {
      // A fix click opens the chooser whose decision re-plans the session,
      // so it refuses the wait the same way the candidate toggle does.
      if (callbacks.isLocked()) return;
      void onFix(fieldId, r.label);
    });
    callbacks.addFix(fix);
    li.append(fix);
  }
  return li;
};

export function showPreview(opts: PreviewOptions): PreviewHandle {
  const style = document.createElement('style');
  style.textContent = OVERLAY_CSS + CSS;
  const panel = document.createElement('div');
  panel.className = 'panel';

  const title = document.createElement('h2');
  title.textContent = '入力内容の確認';
  panel.append(title);

  // Section-shared panel state, owned by the body: the builders below only
  // append to the panel and register listeners, so every element the later
  // sections read stays visible here. Builders are function declarations
  // called in the original order, so construction order never changes.
  // Every select the panel owns, in creation order. The apply wait and the
  // reanalysis busy lock them together with the buttons: a select changed in
  // either window re-plans the session and can skew what the pending
  // transaction records away from what it actually injects.
  const lockedSelects: HTMLSelectElement[] = [];
  // Every listener in the panel guards on this lock state — the same
  // `busy || applying` expression syncButtons writes to the disabled
  // attribute, so the listeners and the attributes share one source of truth.
  // Guarded on the state, not the attribute: a programmatic event dispatched
  // mid-lock must not reach the recording path either.
  const isLocked = (): boolean => busy || applying;
  const onReanalyze = opts.onReanalyze;
  const onFix = opts.onFix;
  const onExpandAll = opts.onExpandAll;
  let addressSelect: HTMLSelectElement | null = null;
  let hasOk = false;
  let busy = false;
  let reanalyzed = false;
  let announcedBusy = false;
  // The apply transaction lock. Same discipline as the reanalysis busy
  // state: buttons lock, the live region announces once per transition,
  // and the panel refuses to close until the transaction resolves — its
  // undo entry is only reachable through this panel.
  let applying = false;
  let announcedApplying = false;

  // replan 配線: 役割・プロファイル・住所の選択欄とその再計画
  // コールバック。AI ガイド配線は showPreview の外 (content.ts 側) のため
  // 本関数の対象外。
  buildReplanControls();
  function buildReplanControls(): void {
  // 役割別の選択欄と用途表示。選択欄の現在値は行に載っている実際に使われた
  // プロファイル id(解決済み)から取り、役割マップに解決できない id が残って
  // いても表示は行に合わせる。用途表示は選択のたびに選択欄の値から作り直す。
  const roleSelection = opts.roleSelection;
  const roleSelects: { role: PersonRole; select: HTMLSelectElement }[] = [];
  let usage: HTMLParagraphElement | null = null;
  const syncUsage = (): void => {
    if (!usage) return;
    const labelOf = (role: PersonRole): string => {
      const id = roleSelects.find((s) => s.role === role)!.select.value;
      return opts.profiles.find((p) => p.id === id)?.label || '選択中のプロファイル';
    };
    usage.textContent = `${ROLE_SELECT_ROLES.map((role) => `${labelOf(role)}を${ROLE_CAPTIONS[role]}に`).join('、')}つかいます`;
  };
  if (roleSelection && hasRoleSelect(opts.rows, opts.profiles)) {
    for (const role of ROLE_SELECT_ROLES) {
      const current = opts.rows.find((r) => r.role === role)?.profileId ?? opts.profiles[0]!.id;
      const rendered = renderSelect(ROLE_CAPTIONS[role], opts.profiles, current, (id) => {
        roleSelection.onChange(role, id);
        syncUsage();
      }, isLocked);
      roleSelects.push({ role, select: rendered.select });
      lockedSelects.push(rendered.select);
      panel.append(rendered.label);
    }
    usage = document.createElement('p');
    usage.className = 'usage';
    syncUsage();
    panel.append(usage);
  } else if (opts.profiles.length > 1) {
    const profile = renderSelect('プロファイル', opts.profiles, opts.selectedProfileId, opts.onProfileChange, isLocked);
    lockedSelects.push(profile.select);
    panel.append(profile.label);
  }

  if (opts.addresses.length > 1) {
    const address = renderSelect('住所', opts.addresses, opts.selectedAddressId, opts.onAddressChange, isLocked);
    lockedSelects.push(address.select);
    panel.append(address.label);
    addressSelect = address.select;
  }
  }

  // plan 描画: 行リスト・ライブリージョン・空表示・互換性表示の
  // 組み立て。行本体の DOM 組み立ては renderRow が所有し、ここは触らない。
  const { list, status, empty, coverage } = buildPlanRows();
  function buildPlanRows(): {
    list: HTMLUListElement; status: HTMLDivElement; empty: HTMLParagraphElement; coverage: HTMLParagraphElement;
  } {
  const list = document.createElement('ul');
  list.setAttribute('aria-busy', 'false');
  const status = document.createElement('div');
  status.setAttribute('role', 'status');
  // Visually hidden live region: no visual/copy change, announces politely once.
  status.setAttribute('style', 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;');
  const empty = document.createElement('p');
  empty.className = 'empty';
  empty.textContent = '入力できる欄が見つかりませんでした';
  // the 相性 summary line, hidden until rows exist.
  const coverage = document.createElement('p');
  coverage.className = 'coverage';
  coverage.hidden = true;
  return { list, status, empty, coverage };
  }
  // 同意配線: 適用・キャンセル・再分析・展開ボタンと報告チェックの
  // 組み立て。適用直前検証の条件式やロック規律は syncButtons が所有し、
  // ここは触らない。
  const { apply, cancel, reanalyze, expand, feedback, feedbackBox } = buildConsentActions();
  function buildConsentActions(): {
    apply: HTMLButtonElement; cancel: HTMLButtonElement; reanalyze: HTMLButtonElement | null;
    expand: HTMLButtonElement | null; feedback: HTMLLabelElement; feedbackBox: HTMLInputElement;
  } {
  const apply = document.createElement('button');
  apply.className = 'primary';
  apply.type = 'button';
  apply.textContent = '入力する';
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.textContent = 'キャンセル';
  const reanalyze = onReanalyze
    ? Object.assign(document.createElement('button'), {
        type: 'button', className: 'reanalyze', textContent: 'AI で分析',
      })
    : null;
  // the expand button replaces the collapsed rows with the full list.
  const expand = onExpandAll
    ? Object.assign(document.createElement('button'), {
        type: 'button', className: 'reanalyze', textContent: '前回と同じ欄を表示',
      })
    : null;
  const feedback = document.createElement('label');
  feedback.className = 'feedback';
  feedback.hidden = true;
  const feedbackBox = document.createElement('input');
  feedbackBox.type = 'checkbox';
  const feedbackText = document.createElement('span');
  feedbackText.textContent = '開発に報告する';
  feedback.title = '公開 issue が開きます。プロファイルの値は送りませんが、ページの見出し文言と URL の一部が含まれます';
  feedback.append(feedbackBox, feedbackText);
  return { apply, cancel, reanalyze, expand, feedback, feedbackBox };
  }
  const syncButtons = () => {
    if (reanalyze) {
      reanalyze.disabled = busy || applying;
      reanalyze.textContent = busy ? '分析中…' : 'AI で分析';
    }
    if (expand) expand.disabled = busy || applying;
    cancel.disabled = busy || applying;
    apply.disabled = busy || applying || !hasOk;
    apply.textContent = applying ? '入力中…' : '入力する';
    feedbackBox.disabled = busy || applying;
    // The selects follow the same lock discipline as the buttons: a change in
    // either window re-plans the session and would skew the pending
    // transaction's recording away from the injected plan.
    for (const select of lockedSelects) select.disabled = busy || applying;
    // The row controls close with the same discipline: a fix click opens the
    // chooser whose decision re-plans the session, and a candidate toggle
    // changes the approval bookkeeping, so either landing inside the wait can
    // skew the pending transaction's recording away from the injected plan.
    // setRows re-creates both after resetting the tracking arrays, and every
    // render path ends in syncButtons, so re-rendered nodes come out locked.
    for (const button of fixButtons) button.disabled = busy || applying;
    for (const { box } of candidateBoxes) box.disabled = busy || applying;
    feedback.hidden = !(reanalyze && reanalyzed);
    list.setAttribute('aria-busy', busy ? 'true' : 'false');
    // Announce only on busy transitions: setRows() also calls syncButtons,
    // so rewriting the live region every time would re-announce mid-analysis.
    if (busy !== announcedBusy) {
      announcedBusy = busy;
      status.textContent = busy ? '分析中…' : '';
    }
    // The applying wait rides the same live region with its own transition
    // guard: reanalysis (busy) cannot start while applying, and setRows
    // during the wait must not re-announce either.
    if (applying !== announcedApplying) {
      announcedApplying = applying;
      status.textContent = applying ? '入力中…' : '';
    }
  };
  const actions = document.createElement('div');
  actions.className = 'actions';
  if (expand) {
    actions.append(expand);
  }
  actions.append(...(reanalyze ? [reanalyze, cancel, apply, feedback] : [cancel, apply]));
  panel.append(list, empty, coverage, actions, status);

  let resultMode = false;
  // the candidates render as opt-in checkboxes. The boxes reset
  // on every setRows (a replan rebuilds the plan), so an approval is always
  // bound to the plan the panel currently shows.
  let currentRows: PreviewRow[] = [];
  let candidateBoxes: { id: string; box: HTMLInputElement }[] = [];
  // the row's fix buttons re-render with the rows; tracked for the lock set
  // like the candidate boxes above.
  let fixButtons: HTMLButtonElement[] = [];
  const approvedCandidates = (): ReadonlySet<string> =>
    new Set(candidateBoxes.filter((b) => b.box.checked).map((b) => b.id));
  const syncHasOk = (): void => {
    // An approved candidate unlocks apply even when no plain ok row does:
    // an overflow-only field would otherwise strand the approval behind a
    // disabled button. The synthetic collapsed-summary row counts
    // too — its status 'ok' states that the hidden rows will fill as approved,
    // so the shortened preview stays usable when the visible rows warn.
    hasOk = currentRows.some((r) => r.status === 'ok') || candidateBoxes.some((b) => b.box.checked);
    syncButtons();
  };
  // The setRows side of the row seam: approval bookkeeping and the
  // fix entry live here, the DOM assembly lives in renderRow.
  const rowCallbacks: RenderRowCallbacks = {
    onFix,
    isLocked,
    addCandidate: (id, box) => { candidateBoxes.push({ id, box }); },
    addFix: (button) => { fixButtons.push(button); },
    onCandidateToggle: syncHasOk,
  };
  const setRows = (rows: PreviewRow[]) => {
    // result mode replaced the panel content, so re-rendering rows
    // would only touch a detached list. Ignore silently: reanalyze (the sole
    // setRows caller after open) has no button in result mode and cannot fire.
    if (resultMode) return;
    currentRows = rows;
    candidateBoxes = [];
    fixButtons = [];
    list.replaceChildren(...rows.map((r) => renderRow(r, rowCallbacks)));
    empty.hidden = rows.length > 0;
    // the compatibility summary. How many of the scanned fields the
    // preview can fill, next to the per-field reasons. Page-derived strings
    // never enter this line — it counts the plan, it does not quote it.
    const fillable = currentRows.filter((r) => r.status === 'ok').length;
    coverage.hidden = rows.length === 0 || fillable === 0;
    coverage.textContent = fillable > 0
      ? `${fillable} / ${currentRows.length} 欄に入力できます（承認後に注入します）`
      : '';
    syncHasOk();
  };

  const setReanalyzing = (v: boolean) => {
    busy = v;
    syncButtons();
  };
  // The apply-wait lock. The close veto rides the same flag: mountPanel
  // consults it on every close attempt, so Escape and external closes stay
  // inert until the transaction resolves into the panel.
  const setApplying = (v: boolean) => {
    applying = v;
    syncButtons();
  };
  // Listener wiring: expand / reanalyze / apply / cancel live in
  // one section. Registration order across elements never mattered (separate
  // targets); DOM assembly order above is untouched. Panel mutual exclusion
  // (creation order) is untouched — this only registers listeners.
  wireActions();
  function wireActions(): void {
  if (expand) {
    expand.addEventListener('click', () => {
      // One-shot: the full list replaces the collapsed view.
      expand.hidden = true;
      onExpandAll?.();
    });
  }
  if (onReanalyze) {
    reanalyze!.addEventListener('click', () => {
      // Guarded on the shared lock reader, not just busy: a programmatic
      // click dispatched in the apply wait must not start a reanalysis
      // whose replan would skew the pending transaction's recording.
      if (isLocked()) return;
      setReanalyzing(true);
      // Defer the call into the chain so a synchronously throwing handler
      // becomes a rejection instead of escaping the listener uncaught.
      void (async () => {
        try {
          await onReanalyze();
          reanalyzed = true;
          syncButtons();
        } catch (e) {
          console.error('JushoAI: reanalysis failed', e);
        } finally {
          setReanalyzing(false);
        }
      })();
    });
  }

  apply.addEventListener('click', () =>
    opts.onApply(feedbackBox.checked && !feedback.hidden, approvedCandidates()));
  cancel.addEventListener('click', () => opts.onCancel());
  }

  setRows(opts.rows);
  // Host creation, Escape handling, and idempotent close live in the panel
  // module; the rendering above is unchanged.
  let mounted!: PanelHandle;
  mounted = mountPanel(
    (_host, root) => { root.append(style, panel); },
    () => opts.onCancel(),
    // While the apply transaction is pending, dismissal must not orphan it:
    // the wait resolves into this panel (result display or undo), so close
    // attempts are refused until setApplying(false). `applying` is declared
    // above and only read on user interaction — never during construction.
    { accessibleName: '入力内容の確認', focus: 'primary', canClose: () => !applying },
  );
  const setAddressId = (id: string): void => {
    if (addressSelect) addressSelect.value = id;
  };
  // the result-view seam. showResult and showUndoResult share the
  // title/head assembly, the content swap, and the resultMode flip; the
  // breakdown and the undo wording stay with the callers.
  const swapToResult = (headText: string, ...rest: HTMLElement[]): void => {
    title.textContent = '入力結果';
    const head = document.createElement('p');
    head.className = 'empty';
    head.textContent = headText;
    panel.replaceChildren(title, head, ...rest);
    resultMode = true;
  };
  // The result views' close button — same teardown as cancel: the panel
  // closes idempotently and the caller drops its handle, so a later open
  // starts from a clean state.
  const doneButton = (): HTMLButtonElement => {
    const done = document.createElement('button');
    done.type = 'button';
    done.textContent = '閉じる';
    done.addEventListener('click', () => opts.onCancel());
    return done;
  };
  // Result mode. Keeps the same mounted panel (focus trap and Escape
  // handling stay intact); only the content is swapped. Breakdown rows reuse
  // the .label/.value grid; the report button carries the one-click issue
  // action supplied by the caller. Labels come from the fill-plan-owned table,
  // shared with the issue-report body.
  const showResult = (summary: FillSummary, onReport: () => void, undo?: { count: number; onUndo(): void }): void => {
    const breakdown = document.createElement('ul');
    breakdown.replaceChildren(
      ...Object.entries(summary.byResult)
        .filter(([, n]) => n > 0)
        // Stable order: applied first, then the rest alphabetically, so the
        // same summary always renders the same list.
        .sort(([a], [b]) => (a === 'filled' ? -1 : b === 'filled' ? 1 : a < b ? -1 : 1))
        .map(([result, n]) => {
          const li = document.createElement('li');
          const label = document.createElement('span');
          label.className = 'label';
          label.textContent = fillResultLabel(result);
          const value = document.createElement('span');
          value.className = 'value';
          value.textContent = `${n}件`;
          li.append(label, value);
          return li;
        }),
    );
    const report = document.createElement('button');
    report.type = 'button';
    report.className = 'report';
    report.textContent = '内訳をissueで報告';
    report.title = '件数内訳入りのGitHub issue下書きを開きます（プロファイル値は含みません）';
    report.addEventListener('click', () => onReport());
    const resultActions = document.createElement('div');
    resultActions.className = 'actions';
    // the undo button only when the latest apply recorded history.
    // The callback resolves through the caller (session.undoLast), and the
    // view swaps to the undo confirmation from there.
    if (undo && undo.count > 0) {
      const undoBtn = document.createElement('button');
      undoBtn.type = 'button';
      // Its own class, not 'report': both buttons once shared 'report' and an
      // E2E selector for the issue-report button kept landing on this one.
      undoBtn.className = 'undo';
      undoBtn.textContent = '元に戻す';
      undoBtn.title = 'JushoAIが入れた欄だけ注入前の空状態に戻します（追記した欄は触りません）';
      undoBtn.addEventListener('click', () => undo.onUndo());
      resultActions.append(undoBtn);
    }
    resultActions.append(report, doneButton());
    swapToResult(
      `適用済み ${summary.filled} / ${summary.total}件（未適用 ${summary.unapplied}件）`,
      breakdown, resultActions,
    );
    // the removed apply button keeps DOM focus otherwise, stranding
    // keyboard users on <body>. Move it to the primary action of this view.
    report.focus();
  };
  const getApplyPoint = (): { x: number; y: number } | null => {
    const rect = apply.getBoundingClientRect();
    if (!isMeasurable(rect)) return null;
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  };
  // post-undo confirmation — the restored/skipped counts and close
  // only. The breakdown report is gone because the history was consumed.
  // The wording rides the chip's single source (undoChipResultText): the
  // panel's skipped set (user/site value changes) is a subset of the chip's
  // reason set, so the generalized sentence stays true here, and the two
  // surfaces can never drift apart again. unresolved is always 0 on the
  // live path — elements resolve live, nothing is left unresolvable.
  const showUndoResult = (restored: number, skipped: number): void => {
    const actions = document.createElement('div');
    actions.className = 'actions';
    const done = doneButton();
    actions.append(done);
    swapToResult(undoChipResultText({ restored, skipped, unresolved: 0 }), actions);
    // The pressed undo button is gone with the result view, so keyboard focus
    // would strand on the page behind without this move (same rationale as
    // the report focus in showResult).
    done.focus();
  };

  return { setRows, setAddressId, showResult, showUndoResult, setApplying, close: () => mounted.close(), getApplyPoint, getHost: () => mounted.host };
}
