import { fieldKeyFor } from '../core/domain-mapping';
import { targetsFromControls, undoFill } from '../dom/fill-plan';
import type { Control, ScannedField } from '../dom/scan-fields';
import {
  UNDO_STASH_CLEAR, UNDO_STASH_PEEK, UNDO_STASH_PUT, parseUndoStashPayload,
} from '../undo-stash';
import type { StashedUndoEntry, UndoStashPayload } from '../undo-stash';

// 再起動をまたいだ undo の復元側。退避された値コピー (署名と値) を、実行時点
// の最新スキャンに対して要素へ再解決し、既存の undoFill 規約 (filled 行だけを
// 空状態へ、追記された行は触れない) で戻す。再解決できない行は「取り消せない」
// として正直に数える — 消えた欄を黙って無視しない。

export interface UndoChipOutcome {
  restored: number;
  skipped: number;
  unresolved: number;
}

export interface StashedUndoDeps {
  // 実行時点のスキャン。起動時に解決せずクリック時点で解決する (遅描画の
  // フォームでも、クリックまでに描画されていれば undo が届く)。
  scan(): ScannedField[];
  fill(el: Control, value: string): void;
}

// 退避行 → ライブ UndoEntry への再解決と undoFill 実行。同一署名の欄が複数
// あるページでも要素ごとに undoFill の snapshot 規約が働くため、注入値を保持
// している要素だけが戻る。欄が存在しない行は unresolved (取り消せない)、
// 存在するがどの要素も注入値を保持していない行は skipped (触れなかった)。
export function runStashedUndo(
  entries: readonly StashedUndoEntry[],
  deps: StashedUndoDeps,
): UndoChipOutcome {
  const byKey = new Map<string, Array<{ el: Control; radioInputs?: HTMLInputElement[] }>>();
  for (const f of deps.scan()) {
    const key = fieldKeyFor(f.meta);
    if (!key) continue;
    const list = byKey.get(key) ?? [];
    list.push({ el: f.el, radioInputs: f.radioInputs });
    byKey.set(key, list);
  }
  let restored = 0;
  let skipped = 0;
  let unresolved = 0;
  for (const row of entries) {
    const found = byKey.get(row.fieldKey);
    if (!found || found.length === 0) {
      unresolved += 1;
      continue;
    }
    const targets = targetsFromControls(
      new Map(found.map((t, i) => [`${row.fieldKey}#${i}`, t])),
      deps.fill,
    );
    const report = undoFill([...targets.values()].map((target) => ({
      fieldId: row.fieldKey,
      value: row.value,
      snapshot: () => target.snapshot(),
      restoreEmpty: () => target.restoreEmpty(),
    })));
    if (report.restored.length > 0) restored += 1;
    else skipped += 1;
  }
  return { restored, skipped, unresolved };
}

export interface UndoChipActions {
  onUndo(): UndoChipOutcome | null;
}

export interface UndoChipRestoreDeps extends StashedUndoDeps {
  peek(host: string): Promise<StashedUndoEntry[] | null>;
  host(): string;
  isExcluded(): boolean;
  consume(): void;
  showChip(actions: UndoChipActions): void;
}

// 起動時の復元: 退避があればチップを出し、クリックで undo が実行される。
// 除外ページでは出さない (peek の待ちの間に効いた場合も)。履歴は 1 回だけ
// 消費する (二度押しは「取り消せる履歴がない」表示に倒れる)。退避が空か
// 読めなければチップを出さず、失敗も failure にしない。
export async function restoreStashedUndoChip(deps: UndoChipRestoreDeps): Promise<void> {
  if (deps.isExcluded()) return;
  const host = deps.host();
  let entries: StashedUndoEntry[] | null;
  try {
    entries = await deps.peek(host);
  } catch {
    return;
  }
  if (deps.isExcluded()) return;
  if (!entries || entries.length === 0) return;
  let consumed = false;
  deps.showChip({
    onUndo: () => {
      if (consumed) return null;
      consumed = true;
      deps.consume();
      return runStashedUndo(entries!, { scan: deps.scan, fill: deps.fill });
    },
  });
}

// 背景への backing (tab-scope への注入面)。put/clear は送りっぱなし (失敗は
// 静かに捨てる: owner 側のミラーが同一起動内を担う)、peek は応答の形を見て
// 「読めなかった」を throw で報告する — 空は { ok: true, payload: null } と
// 別の事実。host は要求元ページのものをそのまま載せ、背景側のフィルタで
// 別 host への値の流出を止める。
export interface UndoStashBacking {
  put(payload: UndoStashPayload): void;
  peek(host: string): Promise<UndoStashPayload | null>;
  clear(): void;
}

export function createBackgroundUndoStash(): UndoStashBacking {
  return {
    put: (payload) => {
      void chrome.runtime.sendMessage({ type: UNDO_STASH_PUT, payload }).catch(() => {});
    },
    peek: async (host) => {
      const res: unknown = await chrome.runtime.sendMessage({ type: UNDO_STASH_PEEK, host });
      if (typeof res !== 'object' || res === null || (res as { ok?: unknown }).ok !== true) {
        throw new Error('undo stash peek failed');
      }
      const payload = (res as { payload?: unknown }).payload;
      return payload ? parseUndoStashPayload(payload) : null;
    },
    clear: () => {
      void chrome.runtime.sendMessage({ type: UNDO_STASH_CLEAR }).catch(() => {});
    },
  };
}
