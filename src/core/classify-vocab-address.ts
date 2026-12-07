import { matchAs, ownLegend } from './dispatch-kit';
import type { MatcherEntry } from './dispatch-kit';
import type { Category } from './types';

const COUNTRY = /country/i;
const ADDR_LINE = /address[_-]?([1-4])/i;
// Maps an ADDR_LINE capture ("1"-"4") to its Category. The single owner of
// the capture↔category correspondence: a Category rename breaks the build
// here (satisfies) instead of slipping through an `as Category` cast.
// Anything outside 1-4 yields null and the caller keeps no-match.
const ADDRESS_LINE_CATEGORIES = {
  '1': 'address1',
  '2': 'address2',
  '3': 'address3',
  '4': 'address4',
} as const satisfies Record<'1' | '2' | '3' | '4', Category>;

export function addressCategory(n: string | undefined): Category | null {
  if (n !== '1' && n !== '2' && n !== '3' && n !== '4') return null;
  return ADDRESS_LINE_CATEGORIES[n];
}
const POSTAL_CODE = /postal[-_ ]?code/i;
const OVERSEAS_CTX = /country|postal|city|state|province|region|street|building|apartment/i;
const FOREIGN_MARK = /半角英数|海外|foreign|english|alphabet/i;

// Entry order inside this array is match priority; the DISPATCH
// composition in classify-rules.ts owns the overall order.
export const addressEntries: readonly MatcherEntry[] = [
  // Overseas address fields are named explicitly (country, address_1..4,
  // postal_code), so they classify without sibling refinement. 国名 alone
  // stays unclassified: on domestic forms it is ambiguous with person names.
  // Bare address1/address2 keep their domestic readings
  // (addressFull/building): the overseas reading needs an overseas
  // context (city/state/street words or a half-width note) in the field
  // or its heading.
  ...ownLegend(COUNTRY, 'country'),
  {
    name: 'address-line-own',
    match: (ctx) => {
      const addrLine = ctx.ownText.match(ADDR_LINE);
      const category = addressCategory(addrLine?.[1]);
      return addrLine && category && OVERSEAS_CTX.test(ctx.overseasCtx)
        ? matchAs(category, 0.7)
        : null;
    },
  },
  {
    name: 'address-line-legend',
    match: (ctx) => {
      const addrLegend = ctx.legendText.match(ADDR_LINE);
      const category = addressCategory(addrLegend?.[1]);
      return addrLegend && category && OVERSEAS_CTX.test(ctx.overseasCtx)
        ? matchAs(category, 0.65)
        : null;
    },
  },
  // postal-code: half-width/foreign note gates both sides; the legend side
  // reads the combined field+heading context.
  ...ownLegend(
    POSTAL_CODE,
    'postalCode',
    (ctx) => FOREIGN_MARK.test(ctx.ownText),
    (ctx) => FOREIGN_MARK.test(ctx.overseasCtx),
  ),
];
