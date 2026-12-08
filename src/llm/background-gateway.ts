import type { Category, FieldMeta } from '../core/types';
import type { AiStatusInfo } from '../ai/types';
import type { ClassifyFailure } from '../core/classifier-failures';
import { aiDownloadRequest, aiStatusRequest, aiTestRequest, auditClearRequest, parseAuditClearResponse, parseStatusResponse, parseTestResponse, type TestResponse } from '../messages';
import { TRANSFER_CHUNK_TIMEOUT_MS, TRANSFER_STATUS_TIMEOUT_MS, TRANSFER_TOTAL_TIMEOUT_MS } from './transfer-contract';
import { send } from './classify-transport';
import { sendWithTimeout } from './timed-call';
import type { CappedAttempt, CappedClassifier, ClassifySchedule } from '../core/classifier';

// cap・timeout は転送契約モジュールが所有する。ステータス既定は
// 正準値への内部別名のまま残す。
const STATUS_TIMEOUT_MS = TRANSFER_STATUS_TIMEOUT_MS;
const DOWNLOAD_TIMEOUT_MS = 120_000;
const TEST_TIMEOUT_MS = 30_000;
const CLEAR_TIMEOUT_MS = 10_000;

const UNKNOWN_STATUS: AiStatusInfo = { status: 'unavailable', provider: 'none' };

// Single backbone for the background calls: public signatures (timeout
// argument, null fallback) stay put while timeout/parse additions land here.
// Thin wrappers above keep their types and defaults untouched.
// WHY null on any failure (vs classify-transport's 'network'): these are
// status/test/audit polling paths whose callers already treat "unknown" as a
// single UI state (UNKNOWN_STATUS / null disables AI and keeps rule-only
// fill working). The classify failure reason travels on the classify wire
// response itself, not through here, so preserving it here would change the
// public signature without a reader.
async function callBackground<T>(msg: unknown, ms: number, parse: (v: unknown) => T | null): Promise<T | null> {
  try {
    return parse(await sendWithTimeout(msg, ms));
  } catch {
    return null;
  }
}

export async function getAiStatusViaBackground(timeoutMs = STATUS_TIMEOUT_MS): Promise<AiStatusInfo> {
  return (await callBackground(aiStatusRequest(), timeoutMs, parseStatusResponse)) ?? UNKNOWN_STATUS;
}

export async function testAiViaBackground(timeoutMs = TEST_TIMEOUT_MS): Promise<TestResponse | null> {
  return callBackground(aiTestRequest(), timeoutMs, parseTestResponse);
}

export async function requestDownloadViaBackground(timeoutMs = DOWNLOAD_TIMEOUT_MS): Promise<boolean> {
  const res = await callBackground(aiDownloadRequest(), timeoutMs, (v) => v);
  return (res as { started?: unknown } | null | undefined)?.started === true;
}

// Delegates the settings-page delete to the background AuditStore so record and
// clear share one write queue; ok:false and a stalled reply both report failure.
export async function clearAuditViaBackground(timeoutMs = CLEAR_TIMEOUT_MS): Promise<boolean> {
  return (await callBackground(auditClearRequest(), timeoutMs, parseAuditClearResponse))?.ok === true;
}

export class BackgroundClassifier implements CappedClassifier {
  constructor(
    private readonly timeoutMs = TRANSFER_CHUNK_TIMEOUT_MS,
    private readonly totalTimeoutMs = TRANSFER_TOTAL_TIMEOUT_MS,
  ) {}

  // transfer-only thin adapter. The chunk run (cap clamp →
  // split → schedule → failure aggregation) is owned by runClassifyPipeline
  // (classify-pipeline/pipeline.ts) as the canonical run; this gateway only
  // forwards its configuration pair (timeout pair) into classify-transport's
  // one bounded send. The wire failure vocabulary lives on the send side.
  async attempt(
    fields: FieldMeta[],
    callerSchedule?: ClassifySchedule,
    opts?: { signal?: AbortSignal; startedAt?: number },
  ): Promise<CappedAttempt & { failureReason: ClassifyFailure | null }> {
    return send(fields, {
      signal: opts?.signal,
      schedule: callerSchedule,
      timeoutMs: this.timeoutMs,
      totalTimeoutMs: this.totalTimeoutMs,
      startedAt: opts?.startedAt,
    });
  }

  async classify(fields: FieldMeta[], _schedule?: ClassifySchedule, opts?: { signal?: AbortSignal }): Promise<Map<string, Category>> {
    return (await this.attempt(fields, _schedule, opts)).map;
  }
}
