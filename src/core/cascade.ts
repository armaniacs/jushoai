import { optionText } from './literals';
import type { Category, FieldMeta, SelectOption } from './types';
import type { Item } from './types';

// The parent-child select cascade (a JSF mojarra.ab shape: choosing the parent
// fires an ajax that renders the child's options). Pure module: the planner
// groups the plan rows with it, and the fill-time continuation replays the
// same grouping — no DOM, no LLM, no chrome API.

// The categories a cascade step may carry. The 塾 combo's hidden selects ride
// confident-unknown (parked) and never enter a plan, so they cannot form a
// chain even when their option shape matches.
export const CASCADE_SELECT_CATEGORIES: ReadonlySet<Category> = new Set<Category>([
  'prefecture', 'city', 'school', 'schoolGrade', 'juku',
]);

// A select whose option list is more than the placeholder: it can be chosen
// now, so it can head a chain.
const isPopulatedSelect = (m: FieldMeta): boolean => m.tag === 'select' && m.options.length > 1;

// The options-only core of the placeholder test, shared with the fill-time
// continuation: a select resting on its placeholder (or still empty) holds at
// most one option. The planner reads it through FieldMeta; the continuation
// reads it through the live option list — one criterion, two readers.
export const isPlaceholderOnlyOptions = (options: readonly SelectOption[]): boolean =>
  options.length <= 1;

// A select resting on its placeholder only: its real options must be rendered
// by the parent's change before any value can match.
export const isPlaceholderOnlySelect = (m: FieldMeta): boolean =>
  m.tag === 'select' && isPlaceholderOnlyOptions(m.options);

export interface CascadeStep {
  // the chain this step belongs to; steps of one chain share the id.
  group: number;
  // the immediate predecessor's field id (null for the chain head). The fill
  // continuation waits only when the predecessor actually filled, so a dead
  // predecessor stops the chain without burning a timeout per remaining step.
  of: string | null;
}

// Chains of consecutive selects in scan order: a populated cascade-category
// select heads the chain, and each following select extends it only while it
// is itself a cascade-category select resting on its placeholder. Any other
// field, category, or shape between two selects breaks the chain, so a
// misdetected pair costs nothing. Consecutive selects are the page's own
// layout promise for this shape (the adachi fixture's 3-stage row) — a form
// that interleaves inputs between the stages gets today's per-field behavior
// instead of a wait.
export function findCascadeChains(items: Item[]): Map<string, CascadeStep> {
  const steps = new Map<string, CascadeStep>();
  let group = -1;
  let head: Item | null = null;
  for (const item of items) {
    const m = item.meta;
    const eligible = m.tag === 'select' && !m.readOnly && !m.disabled
      && CASCADE_SELECT_CATEGORIES.has(item.cls.category);
    if (head === null) {
      // A chain can only start on a populated, fillable select. Every chain
      // gets its own group id: two chains never share a group, so the fill
      // continuation keeps their waits independent.
      if (eligible && isPopulatedSelect(m)) {
        group += 1;
        head = item;
        steps.set(m.id, { group, of: null });
      }
      continue;
    }
    if (eligible && isPlaceholderOnlySelect(m)) {
      steps.set(m.id, { group, of: head.meta.id });
      head = item;
      continue;
    }
    // The chain ends here; this select may head its own chain.
    head = null;
    if (eligible && isPopulatedSelect(m)) {
      group += 1;
      head = item;
      steps.set(m.id, { group, of: null });
    }
  }
  return steps;
}

// The special codes a JSF school cascade carries in its prefecture select
// (海外 = overseas schools, その他 = second-stage manual entry): both open a
// flow the machine must not choose. Matching a profile value onto them would
// silently commit a semantic choice (出身上 = 現住所 is not ours to make), so
// the planner excludes them from the candidate set and the row warns instead.
export function isSpecialCascadeOption(o: SelectOption): boolean {
  for (const t of [o.text, o.value]) {
    const folded = optionText(t);
    if (folded.startsWith('海外') || folded.startsWith('その他')) return true;
  }
  return false;
}
