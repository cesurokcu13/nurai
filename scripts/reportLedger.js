// GitHub Contents API: create without a blob SHA, update with the claim's SHA.
const REF = 'nurai-report-ledger';

export function makeLedger({ apiUrl, repo, token, run, namespace = 'production', fetcher = fetch }) {
  if (!apiUrl || !/^[\w.-]+\/[\w.-]+$/.test(repo || '') || !token || !run || !['production', 'canary'].includes(namespace)) {
    throw new Error('Gönderim kaydı yapılandırılmamış; e-posta gönderilmedi.');
  }
  const headers = { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json', 'X-GitHub-Api-Version': '2022-11-28' };
  const request = (date, payload) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Geçersiz rapor tarihi.');
    const url = apiUrl.replace(/\/$/, '') + '/repos/' + repo + '/contents/claims/' + namespace + '/' + date + '.json';
    return fetcher(url + (payload ? '' : '?ref=' + REF), {
      headers, redirect: 'error', signal: AbortSignal.timeout(15000),
      ...(payload ? { method: 'PUT', body: JSON.stringify(payload) } : {})
    });
  };
  const payload = (state, date, sha) => ({
    branch: REF, message: 'Nurai ' + state + ' ' + date,
    content: Buffer.from(JSON.stringify({ date, state, run, updatedAt: new Date().toISOString() }) + '\n').toString('base64'),
    ...(sha ? { sha } : {})
  });
  return {
    async claim(date) {
      const r = await request(date, payload('claimed', date));
      if (r.status === 201) {
        const sha = (await r.json()).content?.sha;
        if (typeof sha !== 'string' || !sha) throw new Error('Rapor kaydı doğrulanamadı; e-posta gönderilmedi.');
        return sha;
      }
      if (r.status === 409 || r.status === 422) {
        const existing = await request(date);
        if (existing.status === 200) {
          const doc = await existing.json();
          const saved = JSON.parse(Buffer.from(doc.content, 'base64').toString('utf8'));
          if (saved.date === date && ['claimed', 'uncertain', 'accepted'].includes(saved.state)) {
            return { state: saved.state };
          }
        }
      }
      throw new Error('Rapor kaydı alınamadı (HTTP ' + r.status + '); e-posta gönderilmedi.');
    },
    async finish(date, sha, state) {
      const r = await request(date, payload(state, date, sha));
      if (r.status !== 200) throw new Error('Rapor sonucu kaydedilemedi (HTTP ' + r.status + ').');
    }
  };
}

export function istanbulDateTime(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(now).map(({ type, value }) => [type, value]));
  return { date: parts.year + '-' + parts.month + '-' + parts.day, hour: Number(parts.hour) };
}

export function yesterday(date) {
  const d = new Date(date + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export async function sendOnce({ date, automatic, now = () => new Date(), ledger, send, expected }) {
  const checkWindow = () => {
    if (!automatic) return;
    const t = istanbulDateTime(now());
    if (t.hour < 8 || t.hour >= 10 || date !== yesterday(t.date)) {
      throw new Error('Otomatik rapor tarihi veya İstanbul saati uygun değil; e-posta gönderilmedi.');
    }
  };
  checkWindow();
  const claim = await ledger.claim(date);
  if (claim?.state === 'accepted') return { skipped: true };
  if (claim?.state) throw new Error('Rapor için sonuçlanmamış gönderim kaydı var; yeniden gönderilmedi.');
  try {
    checkWindow();
    const info = await send();
    if (info.accepted?.length !== expected || info.rejected?.length !== 0) {
      throw new Error('SMTP sonucu eksik veya belirsiz.');
    }
    await ledger.finish(date, claim, 'accepted');
    return { skipped: false, accepted: info.accepted.length };
  } catch {
    // A crash or a status-write error can leave the original claim. It also
    // blocks retries. Never auto-release a date that may have reached SMTP.
    try { await ledger.finish(date, claim, 'uncertain'); } catch { /* fail closed */ }
    throw new Error('Gönderim tamamlanamadı veya doğrulanamadı; tekrar denemeden önce kaydı ve SMTP sonucunu inceleyin.');
  }
}
