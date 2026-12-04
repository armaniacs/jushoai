import { matchAs } from './dispatch-kit';
import type { DispatchCtx, MatcherEntry } from './dispatch-kit';
import { norm } from './literals';
import type { FieldMeta } from './types';

// Applied only to the person-name step so e.g. a user_email field stays
// an email.
export const NAME_EXCLUDE =
  /件名|題名|商品|品名|店名|国名|ユーザー|ログイン|届け先名|担当者|名義|user|subject|title|holder|card|if different|different (from|than)|(^|[^a-z])cc([^a-z]|$)/;
// sei/mei の前境界は任意の `s` 1 文字を許す (SSeiKanji の `ssei` 救済)。
// `s?` は境界の直後にしか付かないため `sensei` (前が `n`) は従来どおり弾かれる。
// 後境界は非英字・末尾のほか `kanji`/`kana` 接尾辞だけを開ける: 後を無条件に開けると
// `meishi`・`meiko`・`seiko`・`seito`・`meibo` まで拾うため。
export const LAST = /last.?name|family.?name|surname|(^|[^a-z])l_?name|(^|[^a-z])s?sei(?=[^a-z]|$|kanji|kana)|姓|苗字|名字|セイ|せい/;
export const FIRST = /first.?name|given.?name|(^|[^a-z])f_?name|(^|[^a-z])s?mei(?=[^a-z]|$|kanji|kana)|(^|[\s（(［[「【])名($|[\s）)］\]」】*＊:：（(])|メイ|めい/;
// 参加者名 is the WPForms participant-name label and does not fit the
// 氏名/名前 vocabulary. (02)参加者名フリガナ also contains the word, but kana
// attribution is resolveKana's job, so it stays fullNameKana.
export const FULL_NAME = /氏名|お名前|名前|参加者名|full.?name|your.?name|(^|[^a-z])name([^a-z]|$)/;
const ROMAJI_CTX = /半角英数|半角|英字|英文|英語|ローマ字|romaji|alphabet|english/i;

// The email gate for fields whose name contains mail (beside the
// company-name gate). 'email' contains 'mail' as a substring, so one
// includes('mail') catches both (item_mail_1, mail2, mailconf, email_confirm,
// companyEmail, etc.). Only text/tel/email inputs with empty label and nearby
// are targeted: checkboxes (newsletter subscriptions etc.), search, select
// and radio never open. placeholder stays out of the empty condition, same
// as the company-name gate. Returning before EXCLUDE (company|corp|...)
// settles bare names like mail_company as email too.
// Misread guards: form-container names (nichirin's mailform2[0], the tel
// 3-split mailform6[0..2], the address-split mailform7 etc. — 'mail' there
// means the container, not a field) and the send-target mailto (ena; filling
// the user's address could misdeliver) are not picked. The decision folds
// separators, so mail-form and mail_form are excluded the same way.
// Postal-derived names (mailingaddress / mailbox) read 'mail' as the
// postal sense (a mailing address, a mail drop), not the user's address
// column, so their stems join the flat denylist. The bare-mail rescue targets
// stay alive because none of them embeds these stems (mailaddress / mailconf
// / item_mail_1 / email_confirm …).
export const isEmailByName = (m: FieldMeta): boolean =>
  m.tag === 'input' && (m.type === 'text' || m.type === 'tel' || m.type === 'email')
  && m.label.trim() === '' && m.nearby.trim() === ''
  && isBareMailName(m.name);
const isBareMailName = (name: string): boolean => {
  const key = norm(name.trim());
  if (!key.includes('mail')) return false;
  const flat = key.replace(/[\W_]+/g, '');
  return (
    !flat.includes('mailform')
    && !flat.includes('mailto')
    && !flat.includes('mailing')
    && !flat.includes('mailbox')
  );
};

// A half-width note plus a name signal means the field wants a latin name,
// even when name/id alone would read as a plain Japanese name (name_last).
// NAME_EXCLUDE (user/card/company/section words) never qualifies as a
// person name.
const romajiBase = (ctx: DispatchCtx): boolean =>
  ROMAJI_CTX.test(ctx.ownText) && !NAME_EXCLUDE.test(ctx.ownText);

// Entry order inside this array is match priority; the DISPATCH
// composition in classify-rules.ts owns the overall order.
export const nameEntries: readonly MatcherEntry[] = [
  {
    name: 'romaji-full-name',
    match: (ctx) =>
      romajiBase(ctx) && FULL_NAME.test(ctx.ownText) ? matchAs('fullNameRomaji', 0.7) : null,
  },
  {
    name: 'romaji-last-name',
    match: (ctx) =>
      romajiBase(ctx) && LAST.test(ctx.ownText) && !FIRST.test(ctx.ownText)
        ? matchAs('lastNameRomaji', 0.7)
        : null,
  },
  {
    name: 'romaji-first-name',
    match: (ctx) =>
      romajiBase(ctx) && FIRST.test(ctx.ownText) && !LAST.test(ctx.ownText)
        ? matchAs('firstNameRomaji', 0.7)
        : null,
  },
  {
    name: 'romaji-either-name',
    match: (ctx) =>
      romajiBase(ctx) && (LAST.test(ctx.ownText) || FIRST.test(ctx.ownText))
        ? matchAs('fullNameRomaji', 0.7)
        : null,
  },
];
