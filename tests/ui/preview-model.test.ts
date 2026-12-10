import { describe, expect, it } from 'vitest';
import {
  createPreviewModel, defaultRoleProfileIds, hasRoleSelect,
} from '../../src/ui/preview-model';
import type { PreviewRow } from '../../src/ui/preview-model';
import { EMPTY_PROFILE, type Profile } from '../../src/core/types';
import { makeRow } from '../helpers';

// Pure-model pins for the preview state: approval unlock, synthetic-row
// counting, the role gate and defaults, select derivation, and coverage
// counts. No jsdom — the view tests keep the rendering half.

const prof = (id: string, label: string): Profile => ({ ...EMPTY_PROFILE, id, label });
const twoProfiles = [prof('p1', 'メイン'), prof('p2', '仕事用')];
const roleRow = (role: 'child' | 'guardian', profileId: string): PreviewRow => ({
  ...makeRow('ok'), role, profileId,
});
const candidateRow = (): PreviewRow => ({
  ...makeRow('warn-maxlength', ''),
  fieldId: 'f1',
  candidates: [{ kind: 'abbrev', text: 'x' }],
});

describe('hasRoleSelect', () => {
  it('passes only with both roles and two profiles', () => {
    const rows = [roleRow('child', 'p1'), roleRow('guardian', 'p2')];
    expect(hasRoleSelect(rows, twoProfiles)).toBe(true);
    expect(hasRoleSelect(rows, [twoProfiles[0]!])).toBe(false);
    expect(hasRoleSelect([roleRow('child', 'p1')], twoProfiles)).toBe(false);
    expect(hasRoleSelect([makeRow('ok')], twoProfiles)).toBe(false);
  });
});

describe('defaultRoleProfileIds', () => {
  it('assigns self and child to the first profile and guardian to the second', () => {
    expect(defaultRoleProfileIds(twoProfiles, {})).toEqual({
      self: 'p1', child: 'p1', guardian: 'p2',
    });
  });

  it('keeps seeded roles and returns null for a single profile', () => {
    expect(defaultRoleProfileIds(twoProfiles, { child: 'p2' })).toEqual({
      self: 'p1', guardian: 'p2',
    });
    expect(defaultRoleProfileIds([twoProfiles[0]!], {})).toBeNull();
  });
});

describe('PreviewModel approval', () => {
  it('unlocks apply on plain ok rows without any toggle', () => {
    const model = createPreviewModel(twoProfiles);
    model.setRows([makeRow('ok')], { profileId: 'p1', addressId: 'a1' });
    expect(model.hasOk).toBe(true);
    expect([...model.approvedIds()]).toEqual([]);
  });

  it('stays locked on warn-only rows until a candidate is approved', () => {
    const model = createPreviewModel(twoProfiles);
    model.setRows([candidateRow()], { profileId: 'p1', addressId: 'a1' });
    expect(model.hasOk).toBe(false);
    model.toggleCandidate('f1', true);
    expect(model.hasOk).toBe(true);
    expect([...model.approvedIds()]).toEqual(['f1']);
    model.toggleCandidate('f1', false);
    expect(model.hasOk).toBe(false);
  });

  it('counts the synthetic collapsed row as an approval state', () => {
    const model = createPreviewModel(twoProfiles);
    model.setRows([{ label: '前回と同じ', display: '1件', status: 'ok', source: 'rule', synthetic: true }], {
      profileId: 'p1', addressId: 'a1',
    });
    expect(model.hasOk).toBe(true);
  });

  it('binds approvals to the current plan: setRows clears them', () => {
    const model = createPreviewModel(twoProfiles);
    model.setRows([candidateRow()], { profileId: 'p1', addressId: 'a1' });
    model.toggleCandidate('f1', true);
    expect(model.hasOk).toBe(true);
    model.setRows([candidateRow()], { profileId: 'p1', addressId: 'a1' });
    expect(model.hasOk).toBe(false);
    expect([...model.approvedIds()]).toEqual([]);
  });
});

describe('PreviewModel selects', () => {
  it('derives the role selects from the rows provenance', () => {
    const model = createPreviewModel(twoProfiles);
    model.setRows([roleRow('child', 'p2'), roleRow('guardian', 'p1')], {
      profileId: 'p1', addressId: 'a1',
    });
    expect(model.roleProfileIds).toEqual({ child: 'p2', guardian: 'p1' });
    expect(model.profileId).toBe('p1');
    expect(model.addressId).toBe('a1');
  });

  it('falls back to the first profile when a role has no provenance', () => {
    const model = createPreviewModel(twoProfiles);
    model.setRows([makeRow('ok')], { profileId: 'p1', addressId: 'a1' });
    expect(model.roleProfileIds).toEqual({ child: 'p1', guardian: 'p1' });
  });

  it('re-derives the selects on every setRows', () => {
    const model = createPreviewModel(twoProfiles);
    model.setRows([roleRow('child', 'p1'), roleRow('guardian', 'p2')], {
      profileId: 'p1', addressId: 'a1',
    });
    model.setRows([roleRow('child', 'p2'), roleRow('guardian', 'p2')], {
      profileId: 'p2', addressId: 'a2',
    });
    expect(model.roleProfileIds).toEqual({ child: 'p2', guardian: 'p2' });
    expect(model.profileId).toBe('p2');
  });
});

describe('PreviewModel coverage', () => {
  it('counts fillable rows and hides the line when nothing fills', () => {
    const model = createPreviewModel(twoProfiles);
    model.setRows([makeRow('ok'), makeRow('ok'), makeRow('warn-no-value', '')], {
      profileId: 'p1', addressId: 'a1',
    });
    expect(model.coverage()).toEqual({ fillable: 2, total: 3 });
    model.setRows([makeRow('warn-no-value', '')], { profileId: 'p1', addressId: 'a1' });
    expect(model.coverage()).toBeNull();
    model.setRows([], { profileId: 'p1', addressId: 'a1' });
    expect(model.coverage()).toBeNull();
  });
});

describe('PreviewModel lock', () => {
  it('exposes the lock the listeners and the buttons share', () => {
    const model = createPreviewModel(twoProfiles);
    expect(model.locked).toBe(false);
    model.setLocked(true);
    expect(model.locked).toBe(true);
    model.setLocked(false);
    expect(model.locked).toBe(false);
  });
});
