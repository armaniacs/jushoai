import type { Item } from '../core/types';
import type { PlanItem } from '../core/planner';
import type { Address, FieldMeta, PersonRole, Profile, RunContext } from '../core/types';
import type { ClassifyFailure } from '../core/classifier-failures';
import type { FillReport } from '../dom/fill-plan';

// The fill path's caller-facing contract: the inputs a run is built from, the
// effect set the flow needs, and the shapes that cross the seam. Type home
// only — the behavior lives in fill-flow.ts and the classify entry in
// classify-pipeline/pipeline.ts. Re-checked after the run startup moved into
// start-run and its deps shrank to side-effect ports: SessionEnv/SessionPanel
// still reference DOM-adjacent shapes (FillReport, Element), so promoting them
// would break core's DOM-freeness, and SessionInput stays the fill-flow-facing
// slice — the startup's resolved values (the factory snapshot) are a separate
// assembly input, not a promotion target.

// Fill-session inputs that never touch the DOM: the stored profiles/addresses,
// the last-used selection, and the scanned field metadata.
export interface SessionInput {
  profiles: Profile[];
  addresses: Address[];
  lastProfileId?: string;
  // the per-site assignment for this host, when it still exists.
  // 切替は候補提示のみ — it only changes the initial selection.
  assignedProfileId?: string | null;
  lastAddressId?: string;
  // 役割ごとの初期選択(任意)。未載の役割・解決できない id は既定プロファイルに
  // 倒れる。既定の割当て(児童=self=1人目、保護者=2人目)を適用するのは UI 側。
  roleProfileIds?: Partial<Record<PersonRole, string>>;
  metas: FieldMeta[];
  metasById: Map<string, FieldMeta>;
  // the shared classify-once pass for this run. The classify env
  // attaches it to every classify call (see run-env.ts), so the pipeline
  // receives the pass first-class instead of matching metas by reference.
  // Absent in tests and legacy callers — the pipeline normalizes it at its
  // boundary.
  run?: RunContext;
  // the earlier page's approved values for this tab (content-script
  // memory only). A field whose profile value is empty falls back to it.
  carryover?: Record<string, string>;
  englishPage: boolean;
  canReanalyze: boolean;
}

// One classification run's outcome: the classified items plus the aggregated
// failure reason. The run boundary (pending split, chunking, failureReason
// binding) is owned by runClassifyPipeline (classify-pipeline/pipeline.ts) —
// callers only forward the intent (which classifier, which field ids the
// egress gate excluded). A null classifier (or no pending fields) means
// rule-only: the run emits its single aggregated trace line and the reason
// stays null.
export interface SessionClassifyResult {
  items: Item[];
  failureReason: ClassifyFailure | null;
}

// Every DOM / Chrome side effect the flow needs, injected so the ordering is
// unit-testable with fakes. Rendering (showPreview) and status display stay with
// the caller; only the data flow and its order live in the flow.
export interface SessionEnv {
  // Seam-shaped: the failure reason travels on the return value (never into a
  // caller closure). The caller passes intent (which classifier, which field
  // ids the egress gate excluded) through this classify entry
  // (runClassifyPipeline); the apply ordering in fill-flow owns the reason
  // from there.
  // the shared pass rides opts.run first-class. The env attaches the
  // run's pass when the caller does not hand one over — no metas-identity
  // check, so a copied or filtered metas array gets the same pass.
  classify(metas: FieldMeta[], opts: { force?: boolean; englishPage?: boolean; llmSkip?: ReadonlySet<string>; run?: RunContext }): Promise<SessionClassifyResult>;
  // Consent gate over the apply panel; the caller builds it from the panel
  // handle because the button lives inside the closed shadow root.
  checkConsent(panel: SessionPanel): { ok: true } | { ok: false; reason: string };
  // Returns the fill report so the caller can display failures and decide
  // retries; never throws for per-field outcomes (fillPlan isolates those).
  // The undo entries ride the report and stay in session memory. A plan with
  // cascade steps resolves asynchronously (the parent's change must render
  // the child's options first), so the promise shape is allowed; both shapes
  // are awaited by the transaction.
  injectPlan(plan: PlanItem[]): FillReport | Promise<FillReport>;
  persistSelection(sel: { profileId: string; addressId: string }): void;
  openUrl(url: string): void;
  feedbackContext(): { pageHref: string; provider: string; version: string };
  isExcluded(): boolean;
  // the filled entries of an apply merge into the tab-scoped
  // carryover, so the next page of the same tab re-offers them.
  recordCarryover?(entries: readonly { key: string; value: string }[]): void;
}

// The minimal panel surface the consent gate reads, plus the apply lock the
// FillFlow transaction owns: the lock lives on the panel because the panel is
// what refuses closes and disables controls during the wait.
export interface SessionPanel {
  getApplyPoint(): { x: number; y: number } | null;
  getHost(): Element;
  // The transaction sets the wait at entry and clears it on every exit
  // (resolve, abort, or reject), so a second apply during a cascade wait is
  // refused by construction instead of by a caller-side flag.
  setApplying(v: boolean): void;
}
