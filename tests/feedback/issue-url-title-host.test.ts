import { describe, it, expect } from 'vitest';
import {
  buildFeedbackIssueUrl,
  buildPartialIssueUrl,
  publicPageLabel,
  titleHostLabel,
  type FeedbackInput,
  type PartialReportInput,
} from '../../src/feedback/issue-url';
import type { FieldMeta } from '../../src/core/types';

const meta = (id: string): FieldMeta => ({
  id, tag: 'input', type: 'text', name: 'sei', htmlId: 'sei',
  autocomplete: '', label: 'お名前', placeholder: '未来', nearby: '',
  maxLength: null, pattern: '', options: [], readOnly: false, disabled: false,
  value: 'SECRET-PROFILE-VALUE',
});

const input = (pageHref: string): FeedbackInput => ({
  pageHref,
  provider: 'openai',
  version: '0.1.9',
  before: new Map(),
  after: new Map(),
  fields: [meta('jai-0')],
});

const titleOf = (pageHref: string): string => {
  const u = new URL(buildFeedbackIssueUrl('https://github.com/armaniacs/jushoai', input(pageHref)));
  return u.searchParams.get('title') ?? '';
};

const bodyOf = (pageHref: string): string => {
  const u = new URL(buildFeedbackIssueUrl('https://github.com/armaniacs/jushoai', input(pageHref)));
  return u.searchParams.get('body') ?? '';
};

const partialInput = (pageHref: string): PartialReportInput => ({
  pageHref,
  provider: 'openai',
  version: '0.1.9',
  filled: 1,
  unapplied: 0,
  total: 1,
  byResult: {},
});

const partialBodyOf = (pageHref: string): string => {
  const u = new URL(buildPartialIssueUrl('https://github.com/armaniacs/jushoai', partialInput(pageHref)));
  return u.searchParams.get('body') ?? '';
};

const NON_PUBLIC_HREFS = [
  'http://nas/', 'http://nas./', 'http://printer.local/', 'http://PRINTER.LOCAL/',
  'http://10.0.0.5/', 'http://10.1/x', 'http://2130706433/', 'http://8.8.8.8/',
  'http://[fd00::1]/', 'http://build.corp/', 'http://router.home/',
  'http://wiki.local./x', 'http://wiki.local../x', 'http://a..b/',
];

describe('titleHostLabel (PBI-17)', () => {
  it('通常ホストはそのまま残す', () => {
    expect(titleHostLabel('https://example.com/form')).toBe('example.com');
  });

  it('サブドメインはeTLD+1に最小化する', () => {
    expect(titleHostLabel('https://sub.example.com/x')).toBe('example.com');
  });

  it('ccTLDの第二レベル (co.jp相当) を保つ', () => {
    expect(titleHostLabel('https://pro.form-mailer.jp/fms/abc')).toBe('form-mailer.jp');
  });

  it('ポートを除去する', () => {
    expect(titleHostLabel('https://example.com:8080/x')).toBe('example.com');
  });

  it('社内単一ラベルは固定ラベルになり完全形を残さない', () => {
    const label = titleHostLabel('http://intranet-app/form');
    expect(label).toBe('intranet');
    expect(label).not.toContain('intranet-app');
  });

  it('.localホストは固定ラベルになる', () => {
    const label = titleHostLabel('http://printer.local/');
    expect(label).toBe('intranet');
    expect(label).not.toContain('printer.local');
  });

  it('IPリテラルは固定ラベルになりポートを残さない', () => {
    const label = titleHostLabel('http://192.168.1.10:3000/');
    expect(label).toBe('intranet');
    expect(label).not.toContain('192.168.1.10');
    expect(label).not.toContain(':3000');
  });

  it('不正URL・空ホストはunknownフォールバックになる', () => {
    expect(titleHostLabel('not a url')).toBe('unknown');
    expect(titleHostLabel('')).toBe('unknown');
  });
});

describe('buildFeedbackIssueUrl title (PBI-17 BDD)', () => {
  it('題名から完全ホスト名とポートが除去される', () => {
    const title = titleOf('https://app.team.example.com:8443/entry/abc');
    expect(title).toContain('example.com');
    expect(title).not.toContain('app.team.example.com');
    expect(title).not.toContain(':8443');
  });

  it('社内名は固定ラベルになり完全形が残らない', () => {
    const title = titleOf('http://intranet-app:3000/form');
    expect(title).not.toContain('intranet-app');
    expect(title).not.toContain(':3000');
    expect(title).toContain('(intranet)');
  });

  it('不正URLでは題名が安全なフォールバックになる', () => {
    expect(titleOf('not a url')).toContain('(unknown)');
  });

  it('本文の最小表示は維持される (Page行はorigin+先頭セグメントのみ)', () => {
    const u = new URL(buildFeedbackIssueUrl('https://github.com/armaniacs/jushoai', input('https://pro.form-mailer.jp/fms/abc123?token=secret#x')));
    const body = u.searchParams.get('body') ?? '';
    expect(body).toContain('https://pro.form-mailer.jp/fms');
    expect(body).not.toContain('abc123');
    expect(body).not.toContain('token=secret');
  });

  it('同意文言と整合する (値は送らずURLの一部のみが含まれる)', () => {
    // preview.ts: 「プロファイルの値は送りませんが、ページの見出し文言と URL の一部が含まれます」
    const u = new URL(buildFeedbackIssueUrl('https://github.com/armaniacs/jushoai', input('https://example.com/form')));
    const title = u.searchParams.get('title') ?? '';
    const body = u.searchParams.get('body') ?? '';
    expect(title).toContain('開発に報告');
    expect(title).toContain('AIで分析');
    expect(title).not.toContain('SECRET-PROFILE-VALUE');
    expect(body).not.toContain('SECRET-PROFILE-VALUE');
  });
});

describe('非公開ホストクラスのラベル一致', () => {
  it('非公開クラスはtitle/bodyで同一ラベルになりホストを識別できない', () => {
    const hrefs = [
      'http://nas/',
      'http://printer.local/',
      'http://10.0.0.5/',
      'http://[fd00::1]/',
      'http://build.corp/',
      'http://router.home/',
      'http://wiki.local./x',
    ];
    for (const href of hrefs) {
      expect(titleHostLabel(href)).toBe('intranet');
      expect(publicPageLabel(href)).toBe('intranet');
    }
  });

  it('公開IPも範囲に関係なく非公開扱いになる', () => {
    expect(titleHostLabel('http://8.8.8.8/dns')).toBe('intranet');
    expect(publicPageLabel('http://8.8.8.8/dns')).toBe('intranet');
  });

  it('末尾ドット連続・空ラベルのホストも非公開ラベルになる', () => {
    const cases: Array<[string, string]> = [
      ['http://wiki.local../x', 'wiki.local'],
      ['http://nas../', 'nas'],
      ['http://a..b/', 'a..b'],
    ];
    for (const [href, host] of cases) {
      expect(titleHostLabel(href), `title ${href}`).toBe('intranet');
      expect(publicPageLabel(href), `body ${href}`).toBe('intranet');
      expect(titleOf(href) + bodyOf(href), `leak ${href}`).not.toContain(host);
    }
  });

  it('末尾ドット付きの公開ホストはeTLD+1に正規化される', () => {
    expect(titleHostLabel('https://example.com./f')).toBe('example.com');
  });

  it('publicPageLabelは不正URLでunknownフォールバックになる', () => {
    expect(publicPageLabel('not a url')).toBe('unknown');
    expect(publicPageLabel('')).toBe('unknown');
  });
});

describe('本文のPage行 (full・部分レポート両経路)', () => {
  it('社内ホストのPage行は固定ラベルになりoriginも残らない', () => {
    for (const body of [bodyOf('http://intranet-app:3000/form'), partialBodyOf('http://intranet-app:3000/form')]) {
      expect(body).toContain('- Page: intranet');
      expect(body).not.toContain('intranet-app');
      expect(body).not.toContain(':3000');
      expect(body).not.toContain('http://intranet-app');
    }
  });

  it('IPv6ループバックの題名も固定ラベルになる', () => {
    const title = titleOf('http://[::1]:8080/f');
    expect(title).toContain('(intranet)');
    expect(title).not.toContain('::1');
  });

  it('ホストを持たないURLはunknownに倒れる', () => {
    for (const href of ['file:///x', 'http://./']) {
      expect(titleOf(href)).toContain('(unknown)');
      expect(bodyOf(href)).toContain('- Page: unknown');
    }
  });
});

describe('数値ホスト・大文字・末尾ドットの境界', () => {
  it('URLが正規化する省略形数値ホストも非公開ラベルになる', () => {
    for (const href of ['http://10.1/x', 'http://2130706433/']) {
      expect(titleHostLabel(href)).toBe('intranet');
      expect(publicPageLabel(href)).toBe('intranet');
    }
  });

  it('不正なオクテット・5ラベル数値はURLとして拒否されunknownになる', () => {
    for (const href of ['http://999.999.999.999/', 'http://1.2.3.4.5/']) {
      expect(titleHostLabel(href)).toBe('unknown');
      expect(publicPageLabel(href)).toBe('unknown');
    }
  });

  it('大文字ホストは小文字化してから分類される', () => {
    expect(titleHostLabel('http://printer.LOCAL/')).toBe('intranet');
    expect(publicPageLabel('http://printer.LOCAL/')).toBe('intranet');
    // 非特殊スキームはURLが小文字化しない — canonicalHostname の小文字化が防御
    expect(titleHostLabel('foo://Printer.LOCAL/')).toBe('intranet');
    expect(publicPageLabel('foo://Printer.LOCAL/')).toBe('intranet');
    expect(titleHostLabel('https://EXAMPLE.COM/f')).toBe('example.com');
  });

  it('末尾ドット付き単一ラベルも非公開ラベルになる', () => {
    expect(titleHostLabel('http://nas./')).toBe('intranet');
    expect(publicPageLabel('http://nas./')).toBe('intranet');
  });

  it('userinfoはorigin・hostnameに現れない', () => {
    expect(titleHostLabel('https://user:pass@example.com/f')).toBe('example.com');
    expect(publicPageLabel('https://user:pass@example.com/f')).toBe('https://example.com/f');
  });

  it('IPv6ゾーンID付きURLはNodeのパーサでは拒否されunknownになる', () => {
    // Node (Ada) は拒否。Firefox が受理するパーサでは intranet に倒れる — どちらも安全。
    expect(titleHostLabel('http://[fe80::1%25eth0]/')).toBe('unknown');
    expect(publicPageLabel('http://[fe80::1%25eth0]/')).toBe('unknown');
  });
});

describe('hashトークンの負の全数スイープ', () => {
  it('全ホストクラスでtitle/bodyにhash-トークンが現れない', () => {
    const degenerate = ['file:///x', 'http://./', 'not a url', 'https://example.com./f'];
    for (const href of [...NON_PUBLIC_HREFS, ...degenerate]) {
      expect(titleOf(href) + bodyOf(href) + partialBodyOf(href), `full ${href}`).not.toContain('hash-');
    }
  });

  it('非公開ホストの名前はtitle/bodyのどこにも現れない', () => {
    for (const href of NON_PUBLIC_HREFS) {
      const host = new URL(href).hostname.toLowerCase().replace(/\.+$/, '');
      expect(titleOf(href) + bodyOf(href), `full ${href}`).not.toContain(host);
      expect(partialBodyOf(href), `partial ${href}`).not.toContain(host);
    }
  });
});
