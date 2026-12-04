import { describe, expect, it, vi } from 'vitest';
import { runClassifyPipeline } from '../../src/classify-pipeline/pipeline';
import type { Category, FieldMeta } from '../../src/core/types';
import type { FieldClassifier } from '../../src/core/classifier';
import type { ClassifyFailure } from '../../src/core/classifier-failures';
import { makeMeta } from '../helpers';

// The attempt seam's reason binding, moved from the removed content-session
// facade to the pipeline that owns the run boundary (PBI-42/45): the map and
// the failure reason travel together on the return value, sub-threshold
// fields only reach the attempt, and no failure path throws.
function metas(): FieldMeta[] {
  return [
    { meta: makeMeta({ id: 'f-last', label: '氏名（姓）' }), cls: { category: 'lastName', confidence: 0.9, source: 'rule' } },
    { meta: makeMeta({ id: 'f-first', label: '氏名（名）' }), cls: { category: 'firstName', confidence: 0.9, source: 'rule' } },
  ].map((i) => i.meta);
}

describe('runClassifyPipeline: seam-owned reason binding (PBI-42/45)', () => {
  const stubClassifier = (outcome: { map: Map<string, 'email'>; failureReason: ClassifyFailure | null }): FieldClassifier => ({
    classify: async () => outcome.map,
    attempt: async () => ({ map: outcome.map, failureReason: outcome.failureReason }),
  });

  it('stays rule-only with a null classifier and reports no reason', async () => {
    const ms = metas();
    const got = await runClassifyPipeline(null, ms, {});
    expect(got.failureReason).toBeNull();
    expect(got.items).toHaveLength(ms.length);
    expect(got.items.every((i) => i.cls.source === 'rule')).toBe(true);
  });

  it('forwards only sub-threshold fields to the attempt seam (ACCEPT_THRESHOLD不変)', async () => {
    const confident = makeMeta({ id: 'c-conf', label: '氏名（姓）' });
    const pending = makeMeta({ id: 'p-pend', label: 'xxx-unknown-field-zzz' });
    const attempt = vi.fn(async (_fields: FieldMeta[]): Promise<{ map: Map<string, Category>; failureReason: null }> => ({ map: new Map(), failureReason: null }));
    const classifier: FieldClassifier = { classify: async () => new Map(), attempt };
    const got = await runClassifyPipeline(classifier, [confident, pending], {});
    expect(attempt).toHaveBeenCalledOnce();
    expect(attempt.mock.calls[0]![0].map((m) => m.id).sort()).toEqual(['p-pend']);
    expect(got.failureReason).toBeNull();
  });

  it('binds the attempt reason to the return value without a caller closure', async () => {
    const pending = makeMeta({ id: 'p-pend', label: 'xxx-unknown-field-zzz' });
    const got = await runClassifyPipeline(
      stubClassifier({ map: new Map([['p-pend', 'email']]), failureReason: 'network' }),
      [pending],
      {},
    );
    expect(got.failureReason).toBe('network');
    expect(got.items.find((i) => i.meta.id === 'p-pend')?.cls).toMatchObject({ category: 'email', source: 'llm' });
  });

  it('degrades to rule-only with a null reason when the attempt throws', async () => {
    const pending = makeMeta({ id: 'p-pend', label: 'xxx-unknown-field-zzz' });
    const throwing: FieldClassifier = {
      classify: async () => { throw new Error('down'); },
      attempt: async () => { throw new Error('down'); },
    };
    const got = await runClassifyPipeline(throwing, [pending], {});
    expect(got.failureReason).toBeNull();
    expect(got.items).toHaveLength(1);
  });

  it('keeps the error-tagged partial map without throwing (PBI-48 non-throwing contract)', async () => {
    const pending = makeMeta({ id: 'p-pend', label: 'xxx-unknown-field-zzz' });
    // A traced failure carries both the partial map and the error; the seam's
    // classify returns the map instead of rethrowing, unlike a raw classifier.
    const errorTagged: FieldClassifier = {
      classify: async () => { throw new Error('must not be called through the seam'); },
      attempt: async () => ({ map: new Map([['p-pend', 'email' as const]]), failureReason: 'network' }),
    };
    const got = await runClassifyPipeline(errorTagged, [pending], {});
    expect(got.failureReason).toBe('network');
    expect(got.items.find((i) => i.meta.id === 'p-pend')?.cls).toMatchObject({ category: 'email', source: 'llm' });
  });

  it('folds an out-of-vocabulary reason to bad-response (review #5)', async () => {
    const pending = makeMeta({ id: 'p-pend', label: 'xxx-unknown-field-zzz' });
    // A future adapter handing back a non-vocabulary string must not crash the
    // hint lookup (AI_FAILURE_TEXT[reason].hint) downstream.
    const exotic: FieldClassifier = {
      classify: async () => new Map(),
      attempt: async () => ({ map: new Map(), failureReason: 'future-reason' }),
    };
    const got = await runClassifyPipeline(exotic, [pending], {});
    expect(got.failureReason).toBe('bad-response');
  });
});
