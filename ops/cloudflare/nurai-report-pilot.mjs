const repo = 'cesurokcu13/nurai';
const ref = 'fix/nurai-report-reliability';
const dispatchCron = '0 5 * * *';
const checkCron = '0 7 * * *';
const iso = ms => new Date(ms).toISOString().slice(0, 10);
const day = 86_400_000;
function istanbulDate(ms) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return p.year + '-' + p.month + '-' + p.day;
}
export async function runPilot(event, env, { now = Date.now(), request = fetch } = {}) {
  if (![dispatchCron, checkCron].includes(event.cron) || !Number.isFinite(event.scheduledTime)) return 'ignored';
  const first = env.PILOT_FIRST_DAY;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(first || '')) return 'disabled';
  const start = Date.parse(first + 'T00:00:00Z');
  if (!Number.isFinite(start) || iso(start) !== first) return 'disabled';
  const scheduledDate = istanbulDate(event.scheduledTime);
  const offset = (Date.parse(scheduledDate + 'T00:00:00Z') - start) / day;
  if (offset < 0 || offset > 6) return 'outside-pilot';
  const date = iso(start + (offset - 1) * day);
  if (istanbulDate(now) !== scheduledDate) throw new Error('Pilot invocation crossed the Istanbul reporting date.');
  if (event.cron === dispatchCron && (now < event.scheduledTime || now >= event.scheduledTime + 2 * 3600_000)) {
    throw new Error('Pilot dispatch missed the Istanbul morning window.');
  }
  if (event.cron === checkCron && now < event.scheduledTime) throw new Error('Pilot check is early.');
  if (!env.NURAI_GITHUB_TOKEN) throw new Error('Pilot GitHub secret missing.');
  const headers = { Authorization: 'Bearer ' + env.NURAI_GITHUB_TOKEN,
    'User-Agent': 'nurai-report-clock-canary', Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version':'2022-11-28', 'Content-Type':'application/json' };
  const opts = { headers, redirect:'error', signal:AbortSignal.timeout(15000) };
  const root = 'https://api.github.com/repos/' + repo;
  if (event.cron === dispatchCron) {
    const r = await request(root + '/actions/workflows/daily-report.yml/dispatches', { ...opts, method:'POST',
      body: JSON.stringify({ ref, inputs:{ mode:'canary', report_date:date } }) });
    if (r.status !== 204 && r.status !== 200) throw new Error('GitHub pilot dispatch HTTP ' + r.status);
    return 'queued:' + date;
  }
  const r = await request(root + '/contents/claims/canary/' + date + '.json?ref=nurai-report-ledger', opts);
  if (!r.ok) throw new Error('Pilot SMTP receipt not verified for ' + date + ' (HTTP ' + r.status + ').');
  const record = JSON.parse(atob((await r.json()).content.replace(/\s/g, '')));
  if (record.date !== date || record.state !== 'accepted') throw new Error('Pilot SMTP receipt not verified for ' + date + '.');
  return 'smtp-accepted:' + date;
}
export default {
  async scheduled(event, env) { console.log(await runPilot(event, env)); }
};
