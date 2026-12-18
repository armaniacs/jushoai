import { matchDecadeOption, matchEraOption, matchNumberOption } from './eras';
import { matchGenderOption } from './genders';
import { optionText } from './literals';
import { matchPrefectureOption } from './prefectures';
import type { Category, SelectOption } from './types';

// School names, grades, juku names, and cities carry no canonical code table,
// so only an exact option resolves (folded text first, then value). The fold
// (optionText: NFKC, whitespace collapse, case) keeps near-miss notations on
// warn-no-option while absorbing width/spacing/case drift (表記ゆれ).
function matchExactOption(options: SelectOption[], raw: string): SelectOption | null {
  const t = optionText(raw);
  if (!t) return null;
  return options.find((o) => optionText(o.text) === t) ?? options.find((o) => optionText(o.value) === t) ?? null;
}

// Single owner of "resolve a stored value to a select/radio option". Callers
// (buildPlan today) learn one interface instead of one matcher per domain;
// the domain tables and rules below stay as internal seams, not separate
// public contracts, so a new category adds one case here rather than a new
// branch at every call site.
export function matchOption(category: Category, options: SelectOption[], raw: string): SelectOption | null {
  switch (category) {
    case 'prefecture': return matchPrefectureOption(options, raw);
    case 'city': return matchExactOption(options, raw);
    case 'birthEra': return matchEraOption(options, raw);
    case 'gender': return matchGenderOption(options, raw);
    case 'ageDecade': return matchDecadeOption(options, raw);
    case 'birthYear':
    case 'birthMonth':
    case 'birthDay': return matchNumberOption(options, Number(raw));
    case 'school':
    case 'schoolGrade':
    case 'juku': return matchExactOption(options, raw);
    default: return null;
  }
}
