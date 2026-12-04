// The shared bare-name empty-field interpretation: label/nearby both empty
// opens the bare-name gates and placeholder presence must not move the
// verdict (the gates read the name attribute, never the placeholder). The
// parametric pins drive the three exported gates so a drift between their
// empty-field interpretations fails here before any classification pin does.
import { describe, it, expect } from 'vitest';
import { bareNameField } from '../../src/core/dispatch-kit';
import { isSearchBox } from '../../src/core/classify-vocab-misc';
import { isEmailByName } from '../../src/core/classify-vocab-name';
import { isCompanyByName } from '../../src/core/classify-vocab-office';
import { makeMeta } from '../helpers';

// One vocabulary hit and one documented near-miss per gate, so the pins
// assert the empty-field interpretation itself, not a single name match.
const GATES = [
  { label: 'search box', gate: isSearchBox, hit: 'q', miss: 'query2' },
  { label: 'company', gate: isCompanyByName, hit: 'company', miss: 'company1' },
  { label: 'email', gate: isEmailByName, hit: 'item_mail_1', miss: 'mailform2[0]' },
] as const;

describe('bareNameField: the shared empty-field condition', () => {
  it('opens on empty label and nearby', () => {
    expect(bareNameField(makeMeta())).toBe(true);
  });

  it('closes on a non-empty label even with empty nearby', () => {
    expect(bareNameField(makeMeta({ label: 'お名前' }))).toBe(false);
  });

  it('closes on a non-empty nearby even with empty label', () => {
    expect(bareNameField(makeMeta({ nearby: 'お名前' }))).toBe(false);
  });

  it('closes when both label and nearby carry text', () => {
    expect(bareNameField(makeMeta({ label: 'お名前', nearby: 'ご記入ください' }))).toBe(false);
  });

  it('never reads the placeholder', () => {
    expect(bareNameField(makeMeta({ placeholder: '検索キーワード' }))).toBe(true);
    expect(bareNameField(makeMeta({ placeholder: '例）大塚製薬株式会社' }))).toBe(true);
  });

  it('folds whitespace-only label and nearby into empty', () => {
    expect(bareNameField(makeMeta({ label: '  ', nearby: '　' }))).toBe(true);
  });
});

describe('bare-name gates share the empty-field interpretation', () => {
  it.each(GATES)(
    '$label: placeholder presence never moves the gate verdict',
    ({ gate, hit, miss }) => {
      for (const name of [hit, miss]) {
        const expected = gate(makeMeta({ name }));
        for (const placeholder of ['検索キーワード', '例）大塚製薬株式会社']) {
          expect(gate(makeMeta({ name, placeholder })), `name=${name} placeholder=${placeholder}`).toBe(
            expected,
          );
        }
      }
      expect(gate(makeMeta({ name: hit }))).toBe(true);
      expect(gate(makeMeta({ name: miss }))).toBe(false);
    },
  );

  it.each(GATES)(
    '$label: a label or nearby text closes the gate with or without a placeholder',
    ({ gate, hit }) => {
      for (const placeholder of ['', '検索キーワード']) {
        expect(gate(makeMeta({ name: hit, label: 'お名前', placeholder })), `label placeholder=${placeholder}`).toBe(
          false,
        );
        expect(gate(makeMeta({ name: hit, nearby: 'お名前', placeholder })), `nearby placeholder=${placeholder}`).toBe(
          false,
        );
      }
    },
  );

  it.each(GATES)('$label: whitespace-only label/nearby still counts as empty', ({ gate, hit }) => {
    expect(gate(makeMeta({ name: hit, label: '  ' }))).toBe(true);
    expect(gate(makeMeta({ name: hit, nearby: '　' }))).toBe(true);
  });
});
