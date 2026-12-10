import type { CarryEntry } from '../core/carryover';
import type { GuestValues } from '../core/guest';
import type { ApprovalRecord } from '../core/site-approval';
import type { MappingEntry } from '../core/domain-mapping';
import type { UndoHistory } from '../undo-history';
import type { Control } from '../dom/scan-fields';

// The shared port vocabulary for content/ seams. Every seam that touches the
// outside world reuses these atoms instead of inventing its own shape; the
// two wiring modules own the real defaults (flow-state reads stores,
// fill-session writes them) and the entrypoint wires the rest. New ports
// reuse these — a new shape needs a second user first (one adapter is a
// hypothetical seam).
//
// Deliberately absent: Clock and Chrome ports. No seam needs them twice
// today, so typing them now would be the hypothetical seam above. When a
// second timer or message-passing seam appears, add it here and rewire both.

// The exclusion gate, read at every entry.
export interface GatePorts {
  isExcluded(): boolean;
}

// Lazy URL reads. Call-time evaluation preserves the SPA-transition
// semantics: a preview open across a navigation still applies the current
// page's host. Unspecified members fall back to the build-time snapshot.
export interface UrlPorts {
  href(): string;
  host(): string;
}

// Write reporting: a failed write is reported instead of becoming an
// unhandled rejection.
export type PersistPort = (what: string, write: () => Promise<void>) => void;

// Storage writes, bundled by store (host → ids and digests only —
// never profile values).
export interface StorePorts {
  saveLastUsed?: (sel: { profileId: string; addressId: string }) => Promise<void>;
  upsertApproval?: (record: ApprovalRecord) => Promise<void>;
  upsertAssignment?: (host: string, profileId: string) => Promise<void>;
  upsertMapping?: (entry: MappingEntry) => Promise<void>;
}

// Tab-scoped memory ports. Ownership stays in content.ts; seams receive
// references (fillOne and the message handlers share the same owner).
// Startup requires all three; the assembly takes a partial (tests fill in
// only what they observe).
export interface TabPorts {
  mergeCarryover(entries: readonly CarryEntry[]): void;
  consumeGuest(snapshot: GuestValues | null): void;
  undoHistory(): UndoHistory;
}

// Value injection into page fields (prototype-setter discipline lives in
// dom/fill; seams only name the slot).
export type FillPort = (el: Control, value: string) => void;
