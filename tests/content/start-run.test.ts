import { describe, expect, it, vi } from 'vitest';
import { startRun, type StartRunDeps } from '../../src/content/start-run';
import type { ButtonHandle } from '../../src/ui/button';
import type { Address, Profile } from '../../src/core/types';
import { EMPTY_ADDRESS, EMPTY_PROFILE } from '../../src/core/types';
import type { RunStateBundle } from '../../src/content/flow-state';
import type { EgressRow } from '../../src/ai/egress-preview';
import type { EgressDecision } from '../../src/ui/egress-panel';
import type { FieldClassifier } from '../../src/core/classifier';
import type { ApprovalRecord } from '../../src/core/site-approval';
import type { ScannedField } from '../../src/dom/scan-fields';
import { makeMeta } from '../helpers';

// startRun 統合テスト: egress ゲートが見た集合と送信集合の一致を、deps を
// 注入した実連鎖 (prepare → gate → llmSkip → buildRunEnv → session.start →
// runClassifyPipeline → sendSet → classifier.attempt) で貫く。gate 表示と
// 実送信を 1 つの起動段で観測する後継 pin。

const profile: Profile = {
  ...EMPTY_PROFILE, id: 'p1', label: '自宅', lastName: '山田', firstName: '太郎',
  lastNameKana: 'ヤマダ', firstNameKana: 'タロウ', email: 'taro@example.jp', tel: '09012345678',
};
const address: Address = {
  ...EMPTY_ADDRESS, id: 'a1', label: '自宅', zip: '1000001',
  prefecture: '東京都', city: '千代田区', street: '千代田1-1',
};

function scanned(metas: ReturnType<typeof makeMeta>[]): ScannedField[] {
  return metas.map((meta) => ({
    meta,
    el: { isConnected: true, value: '' } as unknown as HTMLInputElement,
  }));
}

describe('startRun: gate→send 不変条件 (実連鎖)', () => {
  it('ゲートが見た pending だけが LLM に届き、taught 欄のメタデータは送られない', async () => {
    // k-last はルール確信 (姓)、b は未確信 (ゲート対象)、c は未確信かつ
    // taught (学習済み対応付けが llmSkip に入る)。
    const metas = [
      makeMeta({ id: 'k-last', label: '氏名（姓）' }),
      makeMeta({ id: 'b', name: 'b-field' }),
      makeMeta({ id: 'c', name: 'c-field' }),
    ];
    const approval: ApprovalRecord = {
      domain: 'example.jp', signature: 's1', profileId: 'p1', addressId: 'a1', digests: {},
    };
    const state: RunStateBundle = {
      data: { profiles: [profile], addresses: [address] },
      last: {},
      priorApprovals: { 'example.jp': approval },
      assignments: {},
      activeMappings: [{ domain: 'example.jp', fieldKey: 'c-field', category: 'lastName' }],
    };
    // the send-side observation point: the pipeline hands the real send set
    // to classifier.attempt, so recording its input records what crosses.
    const sent: string[][] = [];
    const classifier: FieldClassifier = {
      classify: async (fields) => new Map(fields.map((f) => [f.id, 'unknown' as const])),
      attempt: async (fields) => {
        sent.push(fields.map((f) => f.id));
        return { map: new Map(), failureReason: null };
      },
    };
    const gateViews: EgressRow[][] = [];
    const decision: EgressDecision = { mode: 'ai', send: new Set(['b']) };
    const button = {
      setStatus: vi.fn(),
      showError: vi.fn(),
      reposition: () => {},
      destroy: () => {},
    } as unknown as ButtonHandle;
    const deps: StartRunDeps = {
      guest: () => null,
      carryover: () => ({}),
      mergeCarryover: () => {},
      consumeGuest: () => {},
      setLastFailure: () => {},
      closePanels: () => {},
      isExcluded: () => false,
      loadState: async () => state,
      getAiStatus: async () => ({ status: 'available', provider: 'openai' }),
      requestDownload: async () => true,
      notifyNoData: () => {},
      scan: () => scanned(metas),
      readEnglishPage: () => false,
      getHref: () => 'https://example.jp/form',
      getVersion: () => '0.0.0-test',
      confirmEgress: async (rows) => {
        gateViews.push(rows);
        return decision;
      },
      makeClassifier: () => classifier,
    };

    const run = await startRun(document.body, button, deps);

    expect(run).not.toBeNull();
    // ゲートの pending 一覧: 確信欄と taught 欄は載らない (taught meta は
    // ゲートにも LLM にも届かない)。
    expect(gateViews).toHaveLength(1);
    expect(gateViews[0]!.map((r) => r.id)).toEqual(['b']);
    // 実送信集合 = ゲートが承認した集合 (同一 pass の sendSet が決める)。
    expect(sent).toEqual([['b']]);
    // taught id は llmSkip に乗り、送信に含まれない。
    expect(run!.llmSkip).toContain('c');
    expect(run!.llmSkip).not.toContain('b');
    // 実連鎖の成果物: セッションが開始し、承認記録が起動段で解決済み。
    expect(run!.started.excluded).toBe(false);
    // The union's excluded arm has no rows: assert on the started arm only
    // through the narrowing guard (same pattern as fill-flow-session).
    if (!run!.started.excluded) expect(run!.started.rows.length).toBeGreaterThan(0);
    expect(run!.priorApproval).toBe(approval);
    expect(run!.effectiveClassifier).not.toBeNull();
    expect(button.setStatus).toHaveBeenCalled();
    expect(button.showError).not.toHaveBeenCalled();
  });
});
