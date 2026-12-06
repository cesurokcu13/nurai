// Run outside GitHub Actions: 08:00 dispatch / 10:00 check, Europe/Istanbul.
// The caller alerts on exit != 0; no automatic catch-up or resend.
import { istanbulDateTime, yesterday } from './reportLedger.js';

const [command, mode = 'canary', ref = 'main'] = process.argv.slice(2);
if (!['dispatch','check','preview'].includes(command) || !['canary','automatic'].includes(mode)) {
  throw new Error('Kullanım: node scripts/reportClock.js dispatch|check|preview canary|automatic [ref]');
}
const { date: today, hour } = istanbulDateTime();
const date = yesterday(today);
const body = JSON.stringify({ ref, inputs: { mode, report_date: date } });
if (command === 'preview') {
  console.log(body);
} else {
  const { NURAI_GITHUB_TOKEN: token, NURAI_GITHUB_REPOSITORY: repo } = process.env;
  if (!token || !/^[\w.-]+\/[\w.-]+$/.test(repo || '')) throw new Error('GitHub ayarları eksik.');
  const namespace = mode === 'canary' ? 'canary' : 'production';
  const root = 'https://api.github.com/repos/' + repo;
  const headers = { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json', 'X-GitHub-Api-Version': '2022-11-28' };
  const request = (url, extra = {}) => fetch(url, { ...extra, headers, redirect: 'error', signal: AbortSignal.timeout(15000) });
  if (command === 'dispatch') {
    if (hour < 8 || hour >= 10) throw new Error('Tetikleme sabah aralığının dışında; gönderim istenmedi.');
    const r = await request(root + '/actions/workflows/daily-report.yml/dispatches', { method: 'POST', body });
    if (r.status !== 204 && r.status !== 200) throw new Error('GitHub tetikleme sonucu HTTP ' + r.status);
    console.log('GitHub tetikleme isteğini kabul etti; SMTP sonucu henüz bilinmiyor: ' + date);
  } else {
    if (hour < 10) throw new Error('Gönderim penceresi henüz kapanmadı.');
    const r = await request(root + '/contents/claims/' + namespace + '/' + date + '.json?ref=nurai-report-ledger');
    if (r.status === 404) throw new Error('UYARI: Rapor tarihi için gönderim kaydı yok: ' + date);
    if (!r.ok) throw new Error('UYARI: Gönderim kaydı doğrulanamadı (HTTP ' + r.status + ').');
    const result = JSON.parse(Buffer.from((await r.json()).content, 'base64').toString('utf8'));
    if (result.date !== date || result.state !== 'accepted') throw new Error('UYARI: SMTP kabulü doğrulanamadı: ' + date);
    console.log('SMTP kabulü kaydedilmiş (gelen kutusu teslimi ayrı): ' + date);
  }
}
