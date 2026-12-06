import test from 'node:test';
import assert from 'node:assert/strict';
import { makeLedger, sendOnce, yesterday } from './reportLedger.js';

function fixture() {
  const entries = new Map();
  const response = (status, data) => new Response(JSON.stringify(data), { status });
  let calls = 0, failFinish = false, health = 0;
  const config = { apiUrl: 'https://invalid.example', repo: 'example/nurai', token: 'fake', run: '1:1',
    fetcher: async (url, opt) => {
      if (health) return response(health, {});
      const key = url.split('?')[0];
      const old = entries.get(key);
      if (!opt.method) return old ? response(200, old) : response(404, {});
      const body = JSON.parse(opt.body);
      assert.equal(body.branch, 'nurai-report-ledger');
      if (old && !body.sha) return response(422, {});
      if (body.sha && (old?.sha !== body.sha || failFinish)) return response(409, {});
      const next = { sha: String(entries.size + (old ? 100 : 1)), content: body.content };
      entries.set(key, next);
      return response(old ? 200 : 201, { content: next });
    }
  };
  const ledger = makeLedger(config);
  const params = { date: '2026-12-06', automatic: true, now: () => new Date('2026-12-07T05:05:00Z'),
    ledger, expected: 2, send: async () => { calls++; return { accepted: ['a','b'], rejected: [] }; } };
  return { params, config, entries, count: () => calls, failFinish: () => { failFinish = true; }, down: () => { health = 503; } };
}

test('same-day concurrent claim sends once', async () => {
  const f = fixture();
  const a = await Promise.allSettled([sendOnce(f.params), sendOnce(f.params)]);
  assert.equal(f.count(), 1);
  assert.equal(a.filter(r => r.status === 'fulfilled' && !r.value.skipped).length, 1);
});
test('manual and automatic share accepted record, even across invocations', async () => {
  const { params, count, config } = fixture();
  assert.equal((await sendOnce(params)).accepted, 2);
  const result = await sendOnce({ ...params, ledger: makeLedger({ ...config, run: '2:1' }), automatic: false });
  assert.equal(result.skipped, true);
  assert.equal(count(), 1);
});
test('different report date can be sent manually', async () => {
  const f = fixture();
  await sendOnce(f.params);
  await sendOnce({ ...f.params, date: '2026-12-05', automatic: false });
  assert.equal(f.count(), 2);
});
test('ambiguous SMTP outcome blocks retries', async () => {
  const f = fixture();
  await assert.rejects(sendOnce({ ...f.params, send: async () => { throw new Error('lost SMTP response'); } }), /doğrulanamadı/);
  await assert.rejects(sendOnce(f.params), /sonuçlanmamış/);
  assert.equal(f.count(), 0);
});
test('partial SMTP rejection blocks retries', async () => {
  const f = fixture();
  await assert.rejects(sendOnce({ ...f.params, send: async () => ({ accepted: ['a'], rejected: ['b'] }) }), /doğrulanamadı/);
  await assert.rejects(sendOnce(f.params), /sonuçlanmamış/);
  assert.equal(f.count(), 0);
});
test('failed final status write does not allow a resend', async () => {
  const f = fixture(); f.failFinish();
  await assert.rejects(sendOnce(f.params), /doğrulanamadı/);
  await assert.rejects(sendOnce(f.params), /sonuçlanmamış/);
  assert.equal(f.count(), 1);
});
test('ledger unavailable means no SMTP request', async () => {
  const f = fixture(); f.down();
  await assert.rejects(sendOnce(f.params), /HTTP 503/);
  assert.equal(f.count(), 0);
});
test('canary and production claims are isolated', async () => {
  const f = fixture();
  await sendOnce({ ...f.params, ledger: makeLedger({ ...f.config, namespace: 'canary' }) });
  await sendOnce(f.params);
  assert.equal(f.count(), 2);
});
test('17:00 Istanbul blocks before claiming', async () => {
  const f = fixture();
  await assert.rejects(sendOnce({ ...f.params, now: () => new Date('2026-12-07T14:00:00Z') }), /İstanbul/);
  assert.equal(f.entries.size, 0); assert.equal(f.count(), 0);
});
test('08:00 included; 10:00 excluded', async () => {
  const f = fixture();
  await sendOnce({ ...f.params, now: () => new Date('2026-12-07T05:00:00Z') });
  await assert.rejects(sendOnce({ ...f.params, now: () => new Date('2026-12-07T07:00:00Z') }), /İstanbul/);
});
test('wait for claim cannot let a run miss the window', async () => {
  const f = fixture(); let checks = 0;
  await assert.rejects(sendOnce({ ...f.params, now: () => new Date(checks++ ? '2026-12-07T07:00:00Z' : '2026-12-07T06:59:50Z') }), /doğrulanamadı/);
  assert.equal(f.count(), 0);
});
test('automatic requires previous Istanbul day and supports year rollover', async () => {
  const f = fixture();
  assert.equal(yesterday('2027-01-01'), '2026-12-31');
  await assert.rejects(sendOnce({ ...f.params, date: '2026-12-05' }), /İstanbul/);
  assert.equal(f.count(), 0);
});
