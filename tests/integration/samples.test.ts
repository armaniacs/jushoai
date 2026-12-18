import { describe, it, expect } from 'vitest';
import { classifyAll } from '../../src/core/analyze';
import type { FieldClassifier } from '../../src/core/classifier';
import type { Category } from '../../src/core/types';
import { buildPlan } from '../../src/core/planner';
import type { Address, FieldMeta, Profile } from '../../src/core/types';
import { buildPreviewRows } from '../../src/content-run';
import { detectForms } from '../../src/dom/detect-forms';
import { scanFields } from '../../src/dom/scan-fields';
import { showPreview } from '../../src/ui/preview';
import { corpusEntry, expectedFor, type CorpusName } from '../corpus';
import { attachOpenShadow } from '../helpers';
import { isEnglishPageText } from '../../src/core/page-language';

const profile: Profile = {
  id: 'p1', label: 'メイン',
  lastName: '山田', firstName: '太郎', lastNameKana: 'ヤマダ', firstNameKana: 'タロウ',
  lastNameRomaji: 'Yamada', firstNameRomaji: 'Taro',
  gender: '女性',
  birthday: '1990-05-07', school: '都立日比谷高校', department: '普通科', schoolGrade: '', juku: '',
  companyName: '株式会社サンプル', companyDepartment: '開発部', jobTitle: '課長',
  companyNameKana: 'カブシキガイシャサンプル',
  email: 'yamada@example.com', tel: '09012345678',
};
const address: Address = {
  id: 'a', label: 'home', profileId: '', zip: '1000001', prefecture: '東京都', city: '千代田区',
  street: '千代田1-1', building: '千代田ビル101',
  country: 'United States', address1: '#123 Central Apartment',
  address2: '25-15 M.G.Peterson Ave', address3: 'Long Island City',
  address4: 'NEW YORK', postalCode: '11375',
};

async function planFor(
  file: CorpusName, today?: Date, classifier: FieldClassifier | null = null,
): Promise<Record<string, string>> {
  const { html } = corpusEntry(file);
  document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
  const fields = scanFields(document.body);
  const items = await classifyAll(fields.map((f) => f.meta), classifier, {
    englishPage: isEnglishPageText(document.body.textContent ?? ''),
  });
  const plan = buildPlan(items, { profile, address, today });
  const keyOf = new Map(fields.map((f) => [f.meta.id, f.meta.name || f.meta.htmlId]));
  const out: Record<string, string> = {};
  for (const p of plan) if (p.status === 'ok') out[keyOf.get(p.fieldId)!] = p.value;
  return out;
}

describe('sample forms end to end', () => {
  it('table-form', async () => {
    expect(await planFor('table-form.html')).toEqual(expectedFor('table-form.html'));
  });

  it('split-form', async () => {
    expect(await planFor('split-form.html')).toEqual(expectedFor('split-form.html'));
  });

  const demoForms: CorpusName[] = ['demo-registration.html', 'demo-shop-checkout.html', 'demo-request-info.html'];
  it.each(demoForms)('%s fills the ten address fields', async (file) => {
    expect(await planFor(file)).toEqual(expectedFor(file));
  });

  // Only the tel and email fields (by input type) are recognised by the rules; the button needs two such
  // fields to appear. The other eight labels carry no vocabulary the rules know, so only an LLM can place them.
  it('demo-ai-ambiguous is mostly left alone by the rules and filled once the LLM classifies it', async () => {
    expect(await planFor('demo-ai-ambiguous.html')).toEqual(expectedFor('demo-ai-ambiguous.html'));
    const byHtmlId: Record<string, Category> = {
      f1: 'lastName', f2: 'firstName', f3: 'lastNameKana', f4: 'firstNameKana', f5: 'zip',
      f6: 'prefecture', f7: 'addressNoPref', f8: 'building', f9: 'tel', f10: 'email',
    };
    const classify = async (metas: FieldMeta[]): Promise<Map<string, Category>> =>
      new Map<string, Category>(
        metas.map((m): [string, Category] => [m.id, byHtmlId[m.htmlId] ?? 'unknown']),
      );
    const llm: FieldClassifier = {
      classify,
      // fakes speak the unified seam too.
      attempt: async (metas) => ({ map: await classify(metas), failureReason: null }),
    };
    expect(await planFor('demo-ai-ambiguous.html', undefined, llm)).toEqual({
      f1: '山田', f2: '太郎', f3: 'ヤマダ', f4: 'タロウ', f5: '100-0001', f6: '13',
      f7: '千代田区千代田1-1', f8: '千代田ビル101', tel: '090-1234-5678', f10: 'yamada@example.com',
    });
  });

  it('single-field-form', async () => {
    expect(await planFor('single-field-form.html')).toEqual(expectedFor('single-field-form.html'));
  });

  it('furigana-fieldset-form', async () => {
    expect(await planFor('furigana-fieldset-form.html')).toEqual(expectedFor('furigana-fieldset-form.html'));
  });

  it('katakana-fieldset-form', async () => {
    expect(await planFor('katakana-fieldset-form.html')).toEqual(expectedFor('katakana-fieldset-form.html'));
  });

  it('profile-fields-form', async () => {
    expect(await planFor('profile-fields-form.html')).toEqual(expectedFor('profile-fields-form.html'));
  });

  it('roman-name-form fills the half-width name in romaji and keeps the Japanese name', async () => {
    expect(await planFor('roman-name-form.html')).toEqual(expectedFor('roman-name-form.html'));
  });

  it('gender-select-form fills the gender select', async () => {
    expect(await planFor('gender-select-form.html')).toEqual(expectedFor('gender-select-form.html'));
  });

  it('age-decade-select-form fills the decade derived from the birthday', async () => {
    expect(await planFor('age-decade-select-form.html', new Date(2026, 9, 5))).toEqual(expectedFor('age-decade-select-form.html'));
  });

  it('overseas-address-form fills the half-width address in English', async () => {
    expect(await planFor('overseas-address-form.html')).toEqual(expectedFor('overseas-address-form.html'));
  });

  it('formmailer-anketo-gender resolves the prefecture and the gender radios', async () => {
    expect(await planFor('formmailer-anketo-gender.html')).toEqual(expectedFor('formmailer-anketo-gender.html'));
  });

  it('formmailer-raijo-age fills names, address and the age radios', async () => {
    expect(await planFor('formmailer-raijo-age.html')).toEqual(expectedFor('formmailer-raijo-age.html'));
  });

  it('overseas-webform-joshibi fills the real overseas form end to end', async () => {
    expect(await planFor('overseas-webform-joshibi.html')).toEqual(expectedFor('overseas-webform-joshibi.html'));
  });

  it('reinvent-registration-contact fills latin values and leaves the optional ID names empty', async () => {
    expect(await planFor('reinvent-registration-contact.html')).toEqual(expectedFor('reinvent-registration-contact.html'));
  });

  // T3: MS Forms (Tokyo OpenRoaming) minimal reproduction. The live page
  // renders client-side, so the fixture transcribes the reported questions
  // with the real placeholders. Rules fill 1-6; 7 (trailing question) stays
  // unclassified.
  it('ms-forms-openroaming pins the current rule classification', async () => {
    const { html } = corpusEntry('responsepage-aspx.html');
    document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
    const fields = scanFields(document.body);
    expect(fields.map((f) => f.meta.name)).toEqual(['q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7']);
    const items = await classifyAll(fields.map((f) => f.meta), null, {
      englishPage: isEnglishPageText(document.body.textContent ?? ''),
    });
    expect(items.map((i) => i.cls.category)).toEqual([
      'fullName', 'company', 'companyDepartment', 'jobTitle', 'email', 'tel', 'unknown',
    ]);
    expect(items.map((i) => i.cls.confidence)).toEqual([0.7, 0.7, 0.7, 0.7, 0.7, 0.7, 0]);
    expect(items.map((i) => i.cls.source)).toEqual(['rule', 'rule', 'rule', 'rule', 'rule', 'rule', 'rule']);
    expect(await planFor('responsepage-aspx.html')).toEqual(expectedFor('responsepage-aspx.html'));
  });

  // 裸 1欄型 birthday (name=birthday、label 空、placeholder は例示 2002/04/02)。
  // anchored 判定の対象を label・name・id・placeholder に広げたため birthday に
  // 分類され、profile の ISO 値が入る (placeholder 例示の解析はしない設計は不変)。
  // 積水 (name+id とも birthday) と同じ裸形。孤独な pin: 期待値表だけでは
  // 「なぜ birthday か」が読めないため分類を明示する。
  it('ena-request-form classifies the bare single birthday field and fills the ISO value', async () => {
    const { html } = corpusEntry('ena-request-form.html');
    document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
    const fields = scanFields(document.body);
    const birthday = fields.find((f) => f.meta.name === 'birthday')!;
    const items = await classifyAll([birthday.meta], null, {
      englishPage: isEnglishPageText(document.body.textContent ?? ''),
    });
    expect(items[0]!.cls).toMatchObject({ category: 'birthday', confidence: 0.7, source: 'rule' });
    expect(await planFor('ena-request-form.html')).toMatchObject({ birthday: '1990-05-07' });
  });

  // 四柱推命診断 (sodan.yaoyorozuya.com/shichusuimei)。実ページの欄は name/id を
  // 持たず、label 要素の包み込みだけが分類根拠。type=date の生年月日が実 fixture
  // で birthday 分類され ISO が注入されることを pin する。
  it('shichusuimei fills the nameless date birthday through the wrapping-label views', async () => {
    const { html } = corpusEntry('shichusuimei.html');
    document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
    const fields = scanFields(document.body);
    const byLabel = new Map(fields.map((f) => [f.meta.label, f]));
    expect([...byLabel.keys()].sort()).toEqual([
      '出生地の都市から選択（5大都市・経度自動セット）',
      '名前（任意）',
      '性別条件（大運の計算用）',
      '生年月日',
    ]);
    expect(byLabel.get('生年月日')!.meta.type).toBe('date');
    expect(byLabel.has('出生時刻')).toBe(false);
    const items = await classifyAll(fields.map((f) => f.meta), null, {
      englishPage: isEnglishPageText(document.body.textContent ?? ''),
    });
    const birthday = items.find((it) => it.meta.label === '生年月日')!;
    expect(birthday.cls).toMatchObject({ category: 'birthday', confidence: 0.7, source: 'rule' });
    const plan = buildPlan(items, { profile, address });
    const valueByLabel = new Map(
      plan
        .filter((p) => p.status === 'ok')
        .map((p) => [fields.find((f) => f.meta.id === p.fieldId)!.meta.label, p.value]),
    );
    expect(valueByLabel.get('生年月日')).toBe('1990-05-07');
    expect(valueByLabel.get('名前（任意）')).toBe('山田 太郎');
    expect(valueByLabel.get('性別条件（大運の計算用）')).toBe('女性');
  });

  it('anchors the table-form button on the last name field', () => {
    document.body.innerHTML = new DOMParser().parseFromString(corpusEntry('table-form.html').html, 'text/html').body.innerHTML;
    const forms = detectForms(document);
    expect(forms).toHaveLength(1);
    expect(forms[0]!.anchor.el.getAttribute('name')).toBe('n1');
  });

  const anchorFixtures: CorpusName[] = ['12fc22bc297429.html', '2dd1c663300469.html'];
  it.each(anchorFixtures)('anchors the %s button on a text input, not a leading checkbox', (file) => {
    document.body.innerHTML = new DOMParser().parseFromString(corpusEntry(file).html, 'text/html').body.innerHTML;
    const forms = detectForms(document);
    expect(forms.length).toBeGreaterThan(0);
    for (const form of forms) {
      const el = form.anchor.el;
      expect(el instanceof HTMLInputElement && ['text', 'email', 'tel', 'search'].includes(el.type)).toBe(true);
    }
  });

  const inScopeFixtures: CorpusName[] = [
    '12fc22bc297429.html',
    '2dd1c663300469.html',
    'registration.html',
    'forum.html',
    'richell-anketo-rating.html',
    'kosodate-contact.html',
    'library-theater-apply.html',
    'nishimachi-inquiry.html',
    'gis-intl-admission.html',
    'bst-inquire.html',
    'isi-contact.html',
    'ois-contact.html',
    'kigakuen-briefing.html',
    'seedome-openschool.html',
    'ff-csr.html',
    'otsuka-opinion-form.html',
    'mitsuihome-sonota-form.html',
    'mitsui-reform-catalog-form.html',
    'tokyu-land-contact-form.html',
    'kikkoman-website-form.html',
    'smp-regist-inquiry-form.html',
    'toshiba-gx-contact-form.html',
    'ff-webmaster-form.html',
    'ff-procurement-form.html',
    'ff-compliance-hotline-form.html',
    'tokyu-land-kojin-form.html',
    'tokyu-land-tenant-form.html',
    'benesse-inquiry-form.html',
    'brother-inquiry-form.html',
    'kikkoman-media-form.html',
    'kikkoman-works-form.html',
    'aeon-voice-form.html',
    'auhikari-callback-form.html',
    'hamamatsu-kocho-form.html',
    'okayama-inquiry-form.html',
    'fukuoka-teian-form.html',
    'ngk-contact-form.html',
    'lixil-inquiry-form.html',
    'kubota-engine-contact-form.html',
    'mailform.html',
    'opinion-html.html',
    'arakawa-mailform.html',
    'keyence-inquiry-form.html',
    'sysmex-contact-form.html',
    'lasertec-inquiry-form.html',
    'toyoda-gosei-form.html',
    'mitsubishi-materials-form.html',
    'yoshinoya-store-form.html',
    'tonami-luggage-form.html',
    'contact.html',
    'inquiry-html.html',
    'index-asp.html',
    '6932.html',
    'kit-contact-form.html',
    'shimane-inquiry-form.html',
    'aoyama-campus-inquiry.html',
    'aoyama-sagamihara-career.html',
    'smp-openhouse-inquiry.html',
    'sumitomo-latour-inquiry.html',
    'sumifu-step-otoiawase.html',
    'proud-procedure-form.html',
    'tokyu-branz-owner-form.html',
    'tokyu-commercial-form.html',
    'tokyu-cre-form.html',
    'brillia-support-contact.html',
    'hulic-develop-plan.html',
    'mori-webcas-contact.html',
    'openhouse-customer-contact.html',
    'anabuki-general-contact.html',
    'anabuki-landuse-contact.html',
    'toshin-shiryo-form.html',
    'toshin-mendan-form.html',
    'yotsuya-nyujuku-form.html',
    'kumon-annai-form.html',
    'manavis-shiryo-form.html',
    'eikoh-shiryo-form.html',
    'cigr-ir-contact.html',
    'shozemi-contact-form.html',
    'waseda-ac-form.html',
    'morijuku-contact-form.html',
    'wadakohsan-inquiry.html',
    'jiritsu-red-contact-form.html',
    'hhp-site-inquiry.html',
    'nttud-inquiry.html',
    'sekisui-catalog-request.html',
    'tomas-trial-form.html',
    'try-gakuin-reserve-form.html',
    'meiko-contact-form.html',
    'sekisui-inquiry-form.html',
    'keishin-contact-form.html',
    'rinkai-shiryo-form.html',
    'sanaru-contact-form.html',
    'ichishin-contact-form.html',
    'ena-request-form.html',
    'eishinkan-contact-form.html',
    'axis-inquiry-form.html',
    'yotsuya-littleclub-form.html',
    'fujita-contact.html',
    'yamada-holdings-contact.html',
    'apaman-contact.html',
    'jpaa-contact.html',
    'nkanzai-contact.html',
    'responsepage-aspx.html',
    'shizuoka-inquiry.html',
    'sony-inquiry.html',
    'advantest-contact.html',
    'keyence-price.html',
    'sakata-ir.html',
    'hokto-form.html',
    'yukiguni-contact.html',
    'bergearth-contact.html',
    'hoya-7741-contact.html',
    'olympus-7733-contact.html',
    'shimadzu-7701-contact.html',
    'asahi-intecc-7747-contact.html',
    'accretech-7729-contact.html',
    'citizen-7762-contact.html',
    'nakanishi-7716-contact.html',
    'tamron-7740-contact.html',
    'asics-7936-contact.html',
    'yamaha-7951-inquiry.html',
    'takaratomy-7867-inquiry.html',
    'mizuno-8022-ir.html',
    'osakagas-9532-contact.html',
    'jpower-9513-ir.html',
    'tepco-9501-voice.html',
    'energia-9504-inquiry.html',
    'jrcentral-9022-input.html',
    'nx-9147-contact.html',
    'hankyu-9042-goiken.html',
    'nyk-9101-contact.html',
    'mol-9104-ir.html',
    'kline-9107-contact.html',
    'nsuship-9110-contact.html',
    'iino-9119-contact.html',
    'sumitomosoko-9303-contact.html',
    'shibusawa-9304-contact.html',
    'trancy-9310-contact.html',
    'meiko-9357-inquiry.html',
    'ait-9381-ir.html',
    'softbankg-9984-ir.html',
    'ntt-9432-rd.html',
    'obic-4684-inquiry.html',
    'marubeni-8002-ir.html',
    'sumitomocorp-8053-ir.html',
    'toyotatsusho-8015-inquiry.html',
    'sojitz-2768-contact.html',
    'kobebussan-3038-mail.html',
    'medipal-7459-ir.html',
    'ppih-7532-form.html',
    'zensho-7550-hama.html',
    'nomura-8604-contact.html',
    'tokaitokyo-8616-contact.html',
    'iwaicosmo-8707-form.html',
    'sompo-8630-contact.html',
    'daiichi-8750-smp.html',
    'td-8795-contact.html',
    'kanpo-7181-request.html',
    'fpp-7388-ir.html',
    'tokyocentury-8439-contact.html',
    'fuyo-8424-smp.html',
    'aeonfin-8570-ir.html',
    'mitsubishijisho-8802-office.html',
    'hulic-3003-ir.html',
    'tokuyfudosanhd-3289-inquiry.html',
    'openhouse-3288-contact.html',
    'nomura-re-3231-contact.html',
    'starts-8850-ir.html',
    'baycurrent-6532-contact.html',
    'dentsu-4324-ir.html',
    'inpex-1605-ir.html',
    'nittetsukou-1515-smp.html',
    'otaki-1663-other.html',
    'sumiseki-1514-contact.html',
    'kajima-1812-ir.html',
    'sekisuihouse-1928-mail.html',
    'obayashi-1802-contact.html',
    'haseko-1808-contact.html',
    'jgc-1963-inquiry.html',
    'toda-1860-smp.html',
    'pentaocean-1893-inquiry.html',
    'asahi-2502-ir.html',
    'ajinomoto-2802-question.html',
    'kikkoman-2801-ir.html',
    'suntory-2587-contact.html',
    'toyo-2875-inquiry.html',
    'goldwin-8111-inquiry.html',
    'wacoal-3591-contact.html',
    'kurabo-3106-contact.html',
    'gunze-3002-form.html',
    'world-3612-form.html',
    'oji-3861-ir.html',
    'tokkai-3708-contact.html',
    'chuetsu-3877-contact.html',
    'shinetsu-4063-ir.html',
    'fujifilmhd-4901-general.html',
    'mcgc-4188-ir.html',
    'nissanchem-4021-contact.html',
    'tosoh-4042-ir.html',
    'otsukahd-4578-smp.html',
    'daiichisankyo-4568-contact.html',
    'astellas-4503-ir.html',
    'shionogi-4507-fofa.html',
    'ono-4527-contact.html',
    'santen-4536-contact.html',
    'eneos-5020-inquiry.html',
    'idemitsu-5019-spiral.html',
    'nichireki-5011-inquiry.html',
    'ncoke-3315-contact.html',
    'yokohama-5101-inquiry.html',
    'sumitomorubber-5110-smp.html',
    'toyotires-5105-contact.html',
    'sumitomoriko-5191-contact.html',
    'okamoto-5122-contact.html',
    'fujikuracompo-5121-contact.html',
    'nichirin-5184-ir.html',
    'achilles-5142-iri.html',
    'ngk-5333-contact.html',
    'taiheiyo-5233-contact.html',
    'tokaicarbon-5301-inquiry.html',
    'fujimi-5384-survey.html',
    'nipponsteel-5401-ir.html',
    'kobelco-5406-ir.html',
    'yamatokogyo-5444-form.html',
    'daido-5471-ask.html',
    'maruichi-5463-inquiry.html',
    'yodoko-5451-contact.html',
    'tokyosteel-5423-contact.html',
    'nyksteel-5480-contact.html',
    'fujikura-5803-investor.html',
    'uacj-5741-smp.html',
    'sanwa-5929-entry.html',
    'sumco-3436-input.html',
    'rinnai-5947-about.html',
    'lixil-5938-financial.html',
    'tocalo-3433-agree.html',
    'bunka-5930-form.html',
    'yokogawa-5911-inquiry.html',
    'smc-6273-ir.html',
    'komatsu-6301-inquiry.html',
    'kubota-6326-inquiry.html',
    'toyota-7203-faq.html',
    'denso-6902-investors.html',
    'suzuki-7269-catalog.html',
    'shimano-7309-contact.html',
    'aisin-7259-investors.html',
    'kawasaki-7012-annual.html',
    'capcom-9697-alt.html',
    'shiseido-4911-alt.html',
    'mitsuikinzoku-5706-alt.html',
    'kanze-contact.html',
    'bunraku-contact.html',
    'rakugo-contact.html',
    'ntj-goiken-contact.html',
    'bnfw-works-contact.html',
    'bones-contact.html',
    'atlus-contact.html',
    'ldh-contact.html',
    'helloproject-lineup-contact.html',
    'tado-contact.html',
    'sarutahiko-contact.html',
    'tsukannon-contact.html',
    'toba-aquarium-contact.html',
    'toga-contact.html',
    'masumida-contact.html',
    'tsushima-contact.html',
    'tenman-contact.html',
    'miwa-contact.html',
    'toyokawainari-contact.html',
    'nittaiji-contact.html',
    'kasadera-contact.html',
    'jimokuji-contact.html',
    'ryusenji-contact.html',
    'ghiblipark-school-contact.html',
    'legoland-contact.html',
    'nagoyaaqua-contact.html',
    'inuyama-contact.html',
    'hilton-nagoya-contact.html',
    'nagoyatokyu-contact.html',
    'prince-nagoya-contact.html',
    'kanko-nagoya-contact.html',
    'yasukuni-dantai-contact.html',
    'tokyodaijingu-yoyaku-contact.html',
    'hie-kojin-contact.html',
    'kanda-coverage-contact.html',
    'sensoji-gokito-contact.html',
    'zojoji-contact.html',
    'tokyotower-contact.html',
    'skytree-media-contact.html',
    'imperialhotel-contact.html',
    'newotani-banquet-contact.html',
    'palacehotel-contact.html',
    'ritz-tokyo-rfp-contact.html',
    'adachi-gakuen-apply.html',
    'sonylife-lifeplanning.html',
  ];
  it.each(inScopeFixtures)('%s fills the in-scope fields', async (file) => {
    expect(await planFor(file)).toEqual(expectedFor(file));
  });

  // 足立学園(実ページ行構造): for無し control-label の兄弟見出しと fieldset 前の h3 が
  // label/nearby に載ることが人物役割の復活条件。児童側欄は label の児童語だけが根拠
  // (h3 参加者情報入力に役割語は無い)なので word 信頼度、保護者側欄は label と h3 の
  // 両方が保護者語を持つので word+area の一致になる。
  it('adachi-gakuen-apply restores the person roles from the row headings', async () => {
    const { html } = corpusEntry('adachi-gakuen-apply.html');
    document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
    const fields = scanFields(document.body);
    const items = await classifyAll(fields.map((f) => f.meta), null, {
      englishPage: isEnglishPageText(document.body.textContent ?? ''),
    });
    const judge = new Map(items.map((it) => [it.meta.htmlId, `${it.role}(${it.roleReason})`]));
    const childIds = ['form:SSeiKanji', 'form:SMeiKanji', 'form:SSeiKana', 'form:j_idt138'];
    const guardianIds = ['form:j_idt1718', 'form:j_idt1726', 'form:j_idt1748', 'form:j_idt1756'];
    for (const id of childIds) expect(judge.get(id)).toBe('child(word:child)');
    for (const id of guardianIds) expect(judge.get(id)).toBe('guardian(word+area:guardian)');
  });

  // 役割別プロファイルの統合確認。実パイプライン(scanFields→classifyAll→buildPlan、
  // 分類器は null でルールのみ)で、児童行は児童プロファイル、保護者行は保護者
  // プロファイルの値になり、本人欄(生年月日・住所・連絡先)は既定のプロファイル
  // のまま残る。行には役割と使ったプロファイルの出どころが載る。
  it('adachi-gakuen-apply fills child rows from the child profile and guardian rows from the guardian profile', async () => {
    const { html } = corpusEntry('adachi-gakuen-apply.html');
    document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
    const fields = scanFields(document.body);
    const items = await classifyAll(fields.map((f) => f.meta), null, {
      englishPage: isEnglishPageText(document.body.textContent ?? ''),
    });
    // 既定割当て(児童と本人=1件目、保護者=2件目)と同じ形: 本人欄は1件目の値。
    const child: Profile = {
      ...profile, id: 'p-child', label: '児童',
      lastName: '鈴木', firstName: '一郎', lastNameKana: 'スズキ', firstNameKana: 'イチロウ',
    };
    const guardian: Profile = {
      ...profile, id: 'p-guardian', label: '保護者',
      lastName: '田中', firstName: '花子', lastNameKana: 'タナカ', firstNameKana: 'ハナコ',
    };
    const plan = buildPlan(items, {
      profile: child, address,
      roleProfiles: { self: child, child, guardian },
    });
    const metasById = new Map(fields.map((f) => [f.meta.id, f.meta]));
    const byHtmlId = new Map(
      plan.map((p) => [metasById.get(p.fieldId)?.htmlId ?? p.fieldId, p]),
    );
    expect(byHtmlId.get('form:SSeiKanji')).toMatchObject({ value: '鈴木', role: 'child', profileId: 'p-child' });
    expect(byHtmlId.get('form:SMeiKanji')).toMatchObject({ value: '一郎', role: 'child', profileId: 'p-child' });
    expect(byHtmlId.get('form:SSeiKana')).toMatchObject({ value: 'スズキ', role: 'child', profileId: 'p-child' });
    expect(byHtmlId.get('form:j_idt138')).toMatchObject({ value: 'イチロウ', role: 'child', profileId: 'p-child' });
    expect(byHtmlId.get('form:j_idt1718')).toMatchObject({ value: '田中', role: 'guardian', profileId: 'p-guardian' });
    expect(byHtmlId.get('form:j_idt1726')).toMatchObject({ value: '花子', role: 'guardian', profileId: 'p-guardian' });
    expect(byHtmlId.get('form:j_idt1748')).toMatchObject({ value: 'タナカ', role: 'guardian', profileId: 'p-guardian' });
    expect(byHtmlId.get('form:j_idt1756')).toMatchObject({ value: 'ハナコ', role: 'guardian', profileId: 'p-guardian' });
    // 本人欄(氏名以外)は1件目のプロファイルのまま。既定経路と同じ値。
    expect(byHtmlId.get('form:j_idt257')).toMatchObject({ value: '5', role: 'self', profileId: 'p-child' });
    expect(byHtmlId.get('form:j_idt261')).toMatchObject({ value: '7', role: 'self', profileId: 'p-child' });
    expect(byHtmlId.get('form:zipCodeJukensha')).toMatchObject({ value: '1000001', role: 'self', profileId: 'p-child' });
    expect(byHtmlId.get('form:j_idt503')).toMatchObject({ value: '090', role: 'self', profileId: 'p-child' });
    expect(byHtmlId.get('form:j_idt589')).toMatchObject({ value: 'yamada@example.com', role: 'self', profileId: 'p-child' });
  });

  // 選択欄の表示条件。実パイプラインで作った行を使い、児童と保護者の行が揃い
  // プロファイルが2件以上のときだけ児童用・保護者用の2択と用途表示になり、
  // 単一プロファイルや役割マップ無し(既定経路)では従来どおりの1つの選択欄に
  // 戻ることを pin する。
  it('adachi-gakuen-apply opens the two role selects with two profiles and keeps one select otherwise', async () => {
    const { html } = corpusEntry('adachi-gakuen-apply.html');
    document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
    const fields = scanFields(document.body);
    const items = await classifyAll(fields.map((f) => f.meta), null, {
      englishPage: isEnglishPageText(document.body.textContent ?? ''),
    });
    const child: Profile = {
      ...profile, id: 'p-child', label: '児童',
      lastName: '鈴木', firstName: '一郎', lastNameKana: 'スズキ', firstNameKana: 'イチロウ',
    };
    const guardian: Profile = {
      ...profile, id: 'p-guardian', label: '保護者',
      lastName: '田中', firstName: '花子', lastNameKana: 'タナカ', firstNameKana: 'ハナコ',
    };
    const metasById = new Map(fields.map((f) => [f.meta.id, f.meta]));
    const optsFor = (profiles: Profile[], rows: ReturnType<typeof buildPreviewRows>) => ({
      rows,
      addresses: [] as Address[],
      selectedAddressId: '',
      onAddressChange: () => {},
      profiles,
      selectedProfileId: profiles[0]!.id,
      onProfileChange: () => {},
      roleSelection: { onChange: () => {} },
      onApply: () => {},
      onCancel: () => {},
    });
    const sh = attachOpenShadow();
    const handles: ReturnType<typeof showPreview>[] = [];
    try {
      // 2プロファイル+役割行: 児童用と保護者用の2択 + 用途表示。
      const plan = buildPlan(items, {
        profile: child, address,
        roleProfiles: { self: child, child, guardian },
      });
      handles.push(showPreview(optsFor([child, guardian], buildPreviewRows(plan, metasById))));
      const selects = [...sh.root.querySelectorAll('select')];
      expect(selects).toHaveLength(2);
      expect(selects.map((s) => s.closest('label')?.querySelector('span')?.textContent)).toEqual(['児童用', '保護者用']);
      // 選択欄の現在値は行の出どころ(児童=1件目、保護者=2件目)。
      expect(selects.map((s) => s.value)).toEqual(['p-child', 'p-guardian']);
      expect(sh.root.querySelector('.usage')?.textContent).toBe('児童を児童用に、保護者を保護者用につかいます');

      // 単一プロファイル: 従来どおり選択欄なし。
      handles.push(showPreview(optsFor([child], buildPreviewRows(plan, metasById))));
      expect(sh.root.querySelectorAll('select')).toHaveLength(0);

      // 役割マップ無し(既定経路の行)+2プロファイル: 1つの選択欄のまま。
      const defaultPlan = buildPlan(items, { profile: child, address });
      handles.push(showPreview(optsFor([child, guardian], buildPreviewRows(defaultPlan, metasById))));
      const single = [...sh.root.querySelectorAll('select')];
      expect(single).toHaveLength(1);
      expect(single[0]!.closest('label')?.querySelector('span')?.textContent).toBe('プロファイル');
    } finally {
      for (const h of handles) h.close();
      sh.restore();
      document.body.innerHTML = '';
    }
  });

  // 親子 select（カスケード）の計画行。出身欄の 3 連 select は実ページでは
  // cascade-filter-own で unknown に停泊する (pin の移動禁止)。ここでは分類を
  // prefecture/city/school に差し替えた場合の計画形状を pin する: 先頭の
  // 都道府県 select は今の選択肢で ok になり、placeholder だけの子・孫は
  // cascade-wait 行に載り、親欄の fieldId で鎖が繋がる。
  it('adachi-gakuen-apply plans the cascade children as wait rows behind their parents', async () => {
    const { html } = corpusEntry('adachi-gakuen-apply.html');
    document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
    const fields = scanFields(document.body);
    const items = await classifyAll(fields.map((f) => f.meta), null, {
      englishPage: isEnglishPageText(document.body.textContent ?? ''),
    });
    const override = new Map<string, Category>([
      ['form:shussinTodofukenCd', 'prefecture'],
      ['form:shussinShikuchosonCd', 'city'],
      ['form:shusshinSchoolCd', 'school'],
    ]);
    const forced = items.map((it) => {
      const category = override.get(it.meta.htmlId);
      return category ? { ...it, cls: { ...it.cls, category } } : it;
    });
    const plan = buildPlan(forced, { profile, address });
    const metasById = new Map(fields.map((f) => [f.meta.id, f.meta]));
    const byHtmlId = new Map(
      plan.map((p) => [metasById.get(p.fieldId)?.htmlId ?? p.fieldId, p]),
    );
    // 先頭: 特別コード (海外/その他) を候補から除いても東京都は解決する。
    expect(byHtmlId.get('form:shussinTodofukenCd')).toMatchObject({ value: '東京都', status: 'ok' });
    // 子 (市区町村): placeholder だけなので親の change を待つ。
    expect(byHtmlId.get('form:shussinShikuchosonCd')).toMatchObject({
      value: '千代田区', status: 'cascade-wait',
      cascadeOf: byHtmlId.get('form:shussinTodofukenCd')!.fieldId,
    });
    // 孫 (学校): 子が親になる。鎖は 3 段で繋がる。
    expect(byHtmlId.get('form:shusshinSchoolCd')).toMatchObject({
      value: '都立日比谷高校', status: 'cascade-wait',
      cascadeOf: byHtmlId.get('form:shussinShikuchosonCd')!.fieldId,
    });
    // 塾コンボは停泊のまま (計画行なし)。
    expect(byHtmlId.has('form:jukuShikuchosonCd')).toBe(false);
    expect(byHtmlId.has('form:jukuCd')).toBe(false);
    document.body.innerHTML = '';
  });

  // ajax 応答後の形: 親の change が子の選択肢を描画し終えた DOM。子・孫の
  // option が揃っていれば全段が ok になり、cascade-wait 行は残らない。
  it('adachi-gakuen-apply plans the cascade as ok rows once the child options are rendered', async () => {
    const { html } = corpusEntry('adachi-gakuen-apply.html');
    const doc = new DOMParser().parseFromString(html, 'text/html');
    // The ajax answer: 市区町村と学校の選択肢が描画された状態。
    doc.getElementById('form:shussinShikuchosonCd')!.innerHTML =
      '<option value="">選んでください</option><option value="千代田区">千代田区</option>';
    doc.getElementById('form:shusshinSchoolCd')!.innerHTML =
      '<option value="">選んでください</option><option value="日比谷">都立日比谷高校</option>';
    document.body.innerHTML = doc.body.innerHTML;
    const fields = scanFields(document.body);
    const items = await classifyAll(fields.map((f) => f.meta), null, {
      englishPage: isEnglishPageText(document.body.textContent ?? ''),
    });
    const override = new Map<string, Category>([
      ['form:shussinTodofukenCd', 'prefecture'],
      ['form:shussinShikuchosonCd', 'city'],
      ['form:shusshinSchoolCd', 'school'],
    ]);
    const forced = items.map((it) => {
      const category = override.get(it.meta.htmlId);
      return category ? { ...it, cls: { ...it.cls, category } } : it;
    });
    const plan = buildPlan(forced, { profile, address });
    const metasById = new Map(fields.map((f) => [f.meta.id, f.meta]));
    const byHtmlId = new Map(
      plan.map((p) => [metasById.get(p.fieldId)?.htmlId ?? p.fieldId, p]),
    );
    expect(byHtmlId.get('form:shussinTodofukenCd')).toMatchObject({ value: '東京都', status: 'ok' });
    expect(byHtmlId.get('form:shussinShikuchosonCd')).toMatchObject({ value: '千代田区', status: 'ok' });
    expect(byHtmlId.get('form:shusshinSchoolCd')).toMatchObject({ value: '日比谷', status: 'ok' });
    for (const p of plan) expect(p.status).not.toBe('cascade-wait');
    document.body.innerHTML = '';
  });

  // the corpus fixtures carry their real-page radio groups again
  // (formmailer-anketo-gender.html shape). One field per name; each group
  // pins its option count and its rule category. Non-gender groups stay
  // unclassified and never reach a plan row, so the classified results above
  // stay unchanged. Gender groups that resolve are pinned here as gender and
  // by the fill expectations above.
  const radioGroups: Array<[CorpusName, Record<string, [number, Category]>]> = [
    ['richell-anketo-rating.html', {
      field_2953447: [5, 'unknown'], field_2953448: [5, 'unknown'], field_2953449: [5, 'unknown'],
      field_2953450: [5, 'unknown'], field_2953452: [10, 'unknown'], field_2953453: [10, 'unknown'],
    }],
    ['kosodate-contact.html', { 'wpforms[fields][42]': [3, 'unknown'] }],
    ['library-theater-apply.html', { field_6426354: [2, 'unknown'] }],
    ['gis-intl-admission.html', {
      'desired-enrollment': [5, 'unknown'], 'desired-grade': [7, 'unknown'], 'dormitory-accommodation': [3, 'unknown'],
      'japanese-proficiency': [3, 'unknown'], 'jlpt-level': [6, 'unknown'], 'studied-japanese': [2, 'unknown'],
    }],
    ['bst-inquire.html', {
      'student[field_attributes][234537]': [2, 'unknown'],
      'student[gender]': [2, 'gender'],
    }],
    ['isi-contact.html', { Residence_in_Japan: [2, 'unknown'], Preferred_Study_Duration: [3, 'unknown'] }],
    ['kigakuen-briefing.html', { field_5969379: [1, 'unknown'], field_5969384: [2, 'gender'], field_5969388: [2, 'unknown'] }],
  ];
  it('restored radio groups are one field per name with pinned categories', async () => {
    for (const [file, groups] of radioGroups) {
      document.body.innerHTML = new DOMParser().parseFromString(corpusEntry(file).html, 'text/html').body.innerHTML;
      const radios = scanFields(document.body).filter((f) => f.meta.tag === 'radio');
      expect(radios.map((r) => r.meta.name)).toEqual(Object.keys(groups));
      for (const r of radios) expect(r.meta.options.length).toBe(groups[r.meta.name]![0]);
      const items = await classifyAll(radios.map((r) => r.meta), null, {
        englishPage: isEnglishPageText(document.body.textContent ?? ''),
      });
      expect(items.map((i) => i.cls.category)).toEqual(radios.map((r) => groups[r.meta.name]![1]));
    }
  });
});
