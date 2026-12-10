import type { PlanStatus } from '../core/planner';
import type { PersonRole, Profile } from '../core/types';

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

// 役割別選択欄に出す役割(並び順どおり)。
export const ROLE_SELECT_ROLES: readonly PersonRole[] = ['child', 'guardian'];

// 役割別の選択欄を出す条件(単一の編集点)。児童と保護者の両方の行があり、
// プロファイルが2件以上のときだけ2択 UI にする。単一プロファイルや役割が
// 1種のフォームでは従来どおりの1つの選択欄のまま。役割を増やすときはこの
// 関数と ROLE_SELECT_ROLES だけ直す。束ねキーは行の role で、
// 見出し文言には寄らない。
export const hasRoleSelect = (rows: readonly PreviewRow[], profiles: readonly Profile[]): boolean =>
  profiles.length >= 2
  && ROLE_SELECT_ROLES.every((role) => rows.some((r) => r.role === role));

// 役割別選択の既定割当てを純粋データとして返す (児童と本人=1件目、保護者=2件目)。
// 既に選択の載っている役割(シード)は上書きしない。適用は呼出側が session 経由で
// 行い、hasRoleSelect の gate 判定も呼出側に残る — モデルは session を知らない。
export function defaultRoleProfileIds(
  profiles: readonly Profile[],
  seeded: Partial<Record<PersonRole, string>>,
): Partial<Record<PersonRole, string>> | null {
  const first = profiles[0];
  const second = profiles[1];
  if (profiles.length < 2 || first === undefined || second === undefined) return null;
  const assign: Partial<Record<PersonRole, string>> = {};
  if (seeded.self === undefined) assign.self = first.id;
  if (seeded.child === undefined) assign.child = first.id;
  if (seeded.guardian === undefined) assign.guardian = second.id;
  return assign;
}

// The single-profile selection the view renders. Role selections ride the
// rows' provenance instead: setRows derives them from the replanned rows, so
// the model and the session can never disagree on what is shown.
export interface ModelSelection {
  profileId: string;
  addressId: string;
}

// PreviewModel: the preview's state minus the DOM. Rows, the approval set,
// the select values, and the lock live here; the view renders from the
// getters and reports toggle events back. Pure enough to test without jsdom:
// approval unlock, synthetic-row counting, the role gate, and select
// derivation all pin here instead of through the panel.
export interface PreviewModel {
  readonly rows: PreviewRow[];
  readonly locked: boolean;
  readonly hasOk: boolean;
  readonly profileId: string;
  readonly addressId: string;
  readonly roleProfileIds: Partial<Record<PersonRole, string>>;
  // the checked field ids, for the apply callback's approval set.
  approvedIds(): ReadonlySet<string>;
  setRows(rows: PreviewRow[], selection: ModelSelection): void;
  toggleCandidate(fieldId: string, checked: boolean): void;
  setLocked(v: boolean): void;
  // the compatibility summary counts, or null when the line stays hidden
  // (no rows, or nothing fillable).
  coverage(): { fillable: number; total: number } | null;
}

export function createPreviewModel(profiles: readonly Profile[]): PreviewModel {
  let rows: PreviewRow[] = [];
  let approved = new Set<string>();
  let locked = false;
  let profileId = '';
  let addressId = '';
  let roleProfileIds: Partial<Record<PersonRole, string>> = {};

  return {
    get rows(): PreviewRow[] { return rows; },
    get locked(): boolean { return locked; },
    get profileId(): string { return profileId; },
    get addressId(): string { return addressId; },
    get roleProfileIds(): Partial<Record<PersonRole, string>> { return roleProfileIds; },
    get hasOk(): boolean {
      // An approved candidate unlocks apply even when no plain ok row does:
      // an overflow-only field would otherwise strand the approval behind a
      // disabled button. The synthetic collapsed-summary row counts
      // too — its status 'ok' states that the hidden rows will fill as approved,
      // so the shortened preview stays usable when the visible rows warn.
      return rows.some((r) => r.status === 'ok') || approved.size > 0;
    },
    approvedIds: (): ReadonlySet<string> => approved,
    setRows: (next: PreviewRow[], selection: ModelSelection): void => {
      rows = next;
      // A replan rebuilds the plan, so an approval is always bound to the
      // plan the panel currently shows — never carried across plans.
      approved = new Set<string>();
      profileId = selection.profileId;
      addressId = selection.addressId;
      // The select values come from the rows' provenance (the ids the replan
      // actually used), falling back to the first profile. Unresolved ids
      // stay visible rather than silently switching the select.
      const derived: Partial<Record<PersonRole, string>> = {};
      for (const role of ROLE_SELECT_ROLES) {
        derived[role] = next.find((r) => r.role === role)?.profileId ?? profiles[0]?.id;
      }
      roleProfileIds = derived;
    },
    toggleCandidate: (fieldId: string, checked: boolean): void => {
      if (checked) approved.add(fieldId);
      else approved.delete(fieldId);
    },
    setLocked: (v: boolean): void => { locked = v; },
    coverage: (): { fillable: number; total: number } | null => {
      // Page-derived strings never enter this line — it counts the plan,
      // it does not quote it.
      const fillable = rows.filter((r) => r.status === 'ok').length;
      return rows.length === 0 || fillable === 0 ? null : { fillable, total: rows.length };
    },
  };
}
