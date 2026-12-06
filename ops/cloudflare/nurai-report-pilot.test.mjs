import test from 'node:test';
import assert from 'node:assert/strict';
import { runPilot } from './nurai-report-pilot.mjs';
const times = (day, cron='0 5 * * *') => ({ cron, scheduledTime:Date.parse(day+'T'+(cron==='0 5 * * *'?'05':'07')+':00:00Z') });
const env={PILOT_FIRST_DAY:'2026-12-07',NURAI_GITHUB_TOKEN:'test'};
const never=()=>assert.fail('unexpected network request');
test('missing pilot date is inert', async()=>assert.equal(await runPilot(times('2026-12-07'),{}, {request:never}),'disabled'));
test('only seven mornings run', async()=>{
  for (const date of ['2026-12-06','2026-12-14']) assert.equal(await runPilot(times(date),env,{request:never}),'outside-pilot');
});
test('only canary and previous day are sent to the test branch', async()=>{
  const e=times('2026-12-07');
  assert.equal(await runPilot(e,env,{now:e.scheduledTime,request:async (u,o)=>{
    assert.match(u,/\/cesurokcu13\/nurai\/actions\/workflows\/daily-report\.yml\/dispatches$/);
    assert.equal(o.method,'POST');
    assert.deepEqual(JSON.parse(o.body),{ref:'fix/nurai-report-reliability',inputs:{mode:'canary',report_date:'2026-12-06'}});
    return new Response(null,{status:204});
  }}),'queued:2026-12-06');
});
test('late or next-day dispatch makes no request', async()=>{
 const e=times('2026-12-07'); await assert.rejects(runPilot(e,env,{now:e.scheduledTime+7200000,request:never}),/missed/);
 await assert.rejects(runPilot(e,env,{now:e.scheduledTime+86400000,request:never}),/crossed/);
});
test('seventh morning check is read-only and requires SMTP receipt',async()=>{
 const e=times('2026-12-13','0 7 * * *');
 assert.equal(await runPilot(e,env,{now:e.scheduledTime,request:async(u,o)=>{
   assert.match(u,/\/canary\/2026-12-12\.json/); assert.equal(o.method,undefined);
   return Response.json({content:btoa(JSON.stringify({date:'2026-12-12',state:'accepted'}))});
 }}),'smtp-accepted:2026-12-12');
 await assert.rejects(runPilot(e,env,{now:e.scheduledTime,request:async()=>new Response(null,{status:404})}),/not verified/);
});
