import type { PlanStatus } from '../core/planner';
import type { PersonRole, Profile } from '../core/types';
import type { Address } from '../core/types';
import type { FillSummary } from '../dom/fill-plan';
import { isMeasurable } from '../dom/geometry';
import { OVERLAY_CSS } from './overlay';
import { mountPanel, type PanelHandle } from './panel';
import {
  createPreviewModel,
  type ModelSelection, type PreviewRow, type PreviewRowCandidate,
} from './preview-model';
import { createReplanControls } from './preview-replan';
import { createResultView } from './preview-result';

export interface PreviewOptions {
  rows: PreviewRow[];
  addresses: Address[];
  selectedAddressId: string;
  onAddressChange(id: string): void;
  profiles: Profile[];
  selectedProfileId: string;
  onProfileChange(id: string): void;
  // 役割別の選択(任意)。児童と保護者の両方の行がありプロファイルが2件以上の
  // ときだけ(モデルの gate)、児童用・保護者用の2つの選択欄と用途表示を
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
  // Re-renders the rows and the select values from one call: the selection
  // travels with the rows because both come from the same session replan.
  // Omitted selection keeps the model's current values (view-only refresh).
  setRows(rows: PreviewRow[], selection?: ModelSelection): void;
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

// The opt-in checkbox copy per candidate kind (略記, 補助).
const CANDIDATE_TEXT: Record<PreviewRowCandidate['kind'], string> = {
  abbrev: '略記して入れる',
  assist: '補助候補を入れる',
};

// One interactive element the apply-wait and reanalysis locks must disable.
// Row controls register here instead of maintaining one array per control
// kind, so adding a control is one registration.
interface Lockable {
  setDisabled(disabled: boolean): void;
}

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
  // Registers an interactive row control for the shared lock set.
  registerLockable(lockable: Lockable): void;
  // Reports a toggle to the approval owner, then re-syncs the apply button:
  // an approved candidate unlocks apply even when no plain ok row does.
  onCandidateToggle(fieldId: string, checked: boolean): void;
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
        callbacks.onCandidateToggle(fieldId, box.checked);
      });
      callbacks.registerLockable({ setDisabled: (disabled) => { box.disabled = disabled; } });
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
    callbacks.registerLockable({ setDisabled: (disabled) => { fix.disabled = disabled; } });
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
  // The preview's state minus the DOM. Rows, the approval set, the select
  // values, and the lock live in the model; this body only renders from its
  // getters and reports toggle events back.
  const model = createPreviewModel(opts.profiles);
  model.setRows(opts.rows, { profileId: opts.selectedProfileId, addressId: opts.selectedAddressId });
  // Every listener in the panel guards on the model's lock — the same
  // `busy || model.locked` expression syncButtons writes to the disabled
  // attribute, so the listeners and the attributes share one source of truth.
  // Guarded on the state, not the attribute: a programmatic event dispatched
  // mid-lock must not reach the recording path either.
  const isLocked = (): boolean => busy || model.locked;
  const onReanalyze = opts.onReanalyze;
  const onFix = opts.onFix;
  const onExpandAll = opts.onExpandAll;
  let busy = false;
  let reanalyzed = false;
  let announcedBusy = false;
  // The apply transaction lock, owned by the model with the same discipline
  // as the reanalysis busy state: buttons lock, the live region announces
  // once per transition, and the panel refuses to close until the transaction
  // resolves — its undo entry is only reachable through this panel.
  // Announced flag stays view-side: it guards the live region only.
  let announcedApplying = false;

  // 再計画セレクト群は preview-replan が所有する (生成・値同期・用途表示・
  // ロック)。ここは生成して setRows / syncButtons から委譲するだけ。
  // AI ガイド配線は showPreview の外 (content.ts 側) のため本関数の対象外。
  const replan = createReplanControls({
    panel,
    model,
    options: {
      profiles: opts.profiles,
      addresses: opts.addresses,
      onProfileChange: opts.onProfileChange,
      onAddressChange: opts.onAddressChange,
      ...(opts.roleSelection ? { roleSelection: opts.roleSelection } : {}),
    },
    isLocked,
  });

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
    const locked = busy || model.locked;
    if (reanalyze) {
      reanalyze.disabled = locked;
      reanalyze.textContent = busy ? '分析中…' : 'AI で分析';
    }
    if (expand) expand.disabled = locked;
    cancel.disabled = locked;
    apply.disabled = locked || !model.hasOk;
    apply.textContent = model.locked ? '入力中…' : '入力する';
    feedbackBox.disabled = locked;
    // The selects follow the same lock discipline as the buttons: a change in
    // either window re-plans the session and would skew the pending
    // transaction's recording away from the injected plan.
    replan.setDisabled(locked);
    // The row controls close with the same discipline: a fix click opens the
    // chooser whose decision re-plans the session, and a candidate toggle
    // changes the approval bookkeeping, so either landing inside the wait can
    // skew the pending transaction's recording away from the injected plan.
    // setRows re-creates them after clearing the registry, and every render
    // path ends in syncButtons, so re-rendered nodes come out locked.
    for (const lockable of rowLockables) lockable.setDisabled(locked);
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
    if (model.locked !== announcedApplying) {
      announcedApplying = model.locked;
      status.textContent = model.locked ? '入力中…' : '';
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
  // Row-side interactive elements (candidate checkboxes, fix buttons) in one
  // lock set: a new row control registers once instead of joining a per-kind
  // array. setRows clears it together with the rows it points at.
  const rowLockables: Lockable[] = [];
  const approvedCandidates = (): ReadonlySet<string> => model.approvedIds();
  // The setRows side of the row seam: approval bookkeeping and the
  // fix entry live in the model and here, the DOM assembly lives in renderRow.
  const rowCallbacks: RenderRowCallbacks = {
    onFix,
    isLocked,
    registerLockable: (lockable) => { rowLockables.push(lockable); },
    // A toggle reports to the model first, then re-syncs: an approved
    // candidate unlocks apply even when no plain ok row does.
    onCandidateToggle: (id, checked) => { model.toggleCandidate(id, checked); syncButtons(); },
  };
  const setRows = (rows: PreviewRow[], selection?: ModelSelection) => {
    // result mode replaced the panel content, so re-rendering rows
    // would only touch a detached list. Ignore silently: reanalyze (the sole
    // setRows caller after open) has no button in result mode and cannot fire.
    if (resultMode) return;
    model.setRows(rows, selection ?? { profileId: model.profileId, addressId: model.addressId });
    // The selects follow the model: a replan can move the address with the
    // profile, so values are re-synced here instead of a separate address-only
    // path. User edits need no sync — the touched element already shows them.
    replan.sync();
    rowLockables.length = 0;
    list.replaceChildren(...model.rows.map((r) => renderRow(r, rowCallbacks)));
    empty.hidden = model.rows.length > 0;
    // the compatibility summary. How many of the scanned fields the
    // preview can fill, next to the per-field reasons. The counts come from
    // the model; the wording stays view-side.
    const counts = model.coverage();
    coverage.hidden = counts === null;
    coverage.textContent = counts
      ? `${counts.fillable} / ${counts.total} 欄に入力できます（承認後に注入します）`
      : '';
    syncButtons();
  };

  const setReanalyzing = (v: boolean) => {
    busy = v;
    syncButtons();
  };
  // The apply-wait lock. The close veto rides the same flag: mountPanel
  // consults it on every close attempt, so Escape and external closes stay
  // inert until the transaction resolves into the panel.
  const setApplying = (v: boolean) => {
    model.setLocked(v);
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
    // attempts are refused until the model unlocks. `model` is declared
    // above and only read on user interaction — never during construction.
    { accessibleName: '入力内容の確認', focus: 'primary', canClose: () => !model.locked },
  );
  // Result mode. Keeps the same mounted panel (focus trap and Escape
  // handling stay intact); only the content is swapped. The view lives in
  // preview-result.ts; the result-mode flag stays here because setRows reads it.
  const resultView = createResultView({
    panel,
    title,
    onClose: () => opts.onCancel(),
    onSwap: () => { resultMode = true; },
  });
  const getApplyPoint = (): { x: number; y: number } | null => {
    const rect = apply.getBoundingClientRect();
    if (!isMeasurable(rect)) return null;
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  };
  return {
    setRows,
    showResult: resultView.showResult,
    showUndoResult: resultView.showUndoResult,
    setApplying,
    close: () => mounted.close(),
    getApplyPoint,
    getHost: () => mounted.host,
  };
}
