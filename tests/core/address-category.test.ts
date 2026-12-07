import { describe, it, expect } from 'vitest';
import { addressCategory } from '../../src/core/classify-vocab-address';

// PBI-256: the ADDR_LINE capture ("1"-"4") to Category mapping, owned by one
// table instead of an `as Category` cast, so a Category rename breaks the
// build. Anything outside 1-4 yields null and the caller keeps no-match.
describe('addressCategory', () => {
  it('maps captures 1-4 to their categories', () => {
    expect(addressCategory('1')).toBe('address1');
    expect(addressCategory('4')).toBe('address4');
  });

  it('returns null outside the capture range', () => {
    expect(addressCategory('5')).toBeNull();
    expect(addressCategory('0')).toBeNull();
    expect(addressCategory('')).toBeNull();
  });

  it('returns null without a capture', () => {
    expect(addressCategory(undefined)).toBeNull();
  });
});
