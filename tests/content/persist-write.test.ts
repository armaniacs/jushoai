import { describe, it, expect, vi } from 'vitest';
import { fastWaitFor } from '../helpers';
import { persistWrite } from '../../src/content/persist-write';

// the content script's fire-and-forget store writes used to be
// `void write()` / `void (async () => ...)()` — a failure surfaced as an
// unhandled rejection that nobody identified. persistWrite owns the catch and
// reports through console.warn instead.
describe('persistWrite', () => {
  it('reports a failed write through console.warn instead of an unhandled rejection', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const failure = new Error('quota exceeded');
    persistWrite('最終使用状態', () => Promise.reject(failure));
    await fastWaitFor(() => {
      expect(warn).toHaveBeenCalledWith('[JushoAI] 最終使用状態の保存に失敗しました', failure);
    });
    warn.mockRestore();
  });

  it('stays silent when the write resolves', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    let wrote = false;
    persistWrite('サイトごとの割当て', async () => { wrote = true; });
    await fastWaitFor(() => expect(wrote).toBe(true));
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
