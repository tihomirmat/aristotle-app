import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as rules from '../../base44/shared/reviewRules.js';
import {questions,profileChanges,modulesFromSpeech} from '../../src/lib/biroSetup.js';

const workflow = JSON.parse(readFileSync('base44/workflows/Review Request ob spremembi statusa leada.jsonc','utf8'));
const program = readFileSync('base44/functions/reviewAfterService/entry.ts','utf8').replace(/^import .*$/gm,'');
function fixture(hours=24,role='admin'){
  let handle;
  let clock=Date.now();
  const b={id:'b',owner_email:'user@example.invalid',subscription_status:'active',pillar_reviews:true,google_review_link:'https://g.page/r/Example/review',review_requests_enabled:true,review_request_delay_hours:hours};
  const l={id:'l',business_id:'b',email:'a@example.invalid',status:'converted',consent_email:true,owner_email:b.owner_email,updated_date:'2026-12-01'};
  const drafts=[];
  const sr={Business:{filter:async()=>[b]},Lead:{filter:async()=>[l]},DraftMessage:{filter:async()=>drafts,create:async d=>{const row={id:'r',...d}; drafts.push(row);return row;}}};
  const client={auth:{me:async()=>role?{role}:null},asServiceRole:{entities:sr}};
  vm.runInNewContext(program,{...rules,Date:class extends Date {static now(){return clock;}},Response,createClientFromRequest:()=>client,Deno:{serve:fn=>{handle=fn;}}});
  const run=async(action,body={})=>{const r=await handle({json:async()=>({action,lead_id:l.id,...body})});return r.json();};
  return {run,b,l,drafts,advance:()=>{clock+=hours*3600000;}};
}
for(const [duration,iso] of [[2,'PT2H'],[24,'P1D'],[72,'P3D']])test('Čakanje in ročna potrditev '+duration+' h',async()=>{
  const flow=Object.assign({},...workflow.definition.do);
  assert.equal(flow.plan.with.function_name,'reviewAfterService');
  assert.equal(flow['pocakaj_'+duration].wait,iso);
  assert.equal(flow['pocakaj_'+duration].then,'pripravi');
  const f=fixture(duration);
  const plan=await f.run('plan');
  assert.equal(plan.hours,duration);
  assert.equal((await f.run('finish',plan)).skipped,true);
  assert.equal(f.drafts.length,0);
  f.advance();
  assert.ok((await f.run('finish',plan)).pending);
  assert.equal(f.drafts.length,1);
  assert.equal(f.drafts[0].status,'pending');
  assert.ok(f.drafts[0].body.includes(f.b.google_review_link));
  assert.ok((await f.run('finish',plan)).skipped);
  assert.equal(f.drafts.length,1);
});
for(const [label,change] of [
 ['odjava',f=>f.l.status='unsubscribed'],
 ['umik soglasja',f=>f.l.consent_email=false],
 ['ni več stranka',f=>f.l.status='replied'],
 ['izključen modul',f=>f.b.pillar_reviews=false],
 ['izključena priprava',f=>f.b.review_requests_enabled=false],
 ['skrit modul',f=>f.b.enabled_features=['inbox']],
 ['zamenjava podjetja',f=>f.l.business_id='other'],
 ['drugi lastnik',f=>f.l.owner_email='other@example.invalid'],
 ['urejen kontakt',f=>f.l.updated_date='newer'],
 ['napačna povezava',f=>f.b.google_review_link='https://example.invalid'],
 ['pretekla naročnina',f=>f.b.subscription_status='cancelled'],
 ['demo',f=>f.l.is_demo=true],
 ['prošnja že poslana',f=>f.drafts.push({status:'sent',sent_at:new Date().toISOString()})]
])test('Ustavi pripravo — '+label,async()=>{
  const f=fixture();const p=await f.run('plan');change(f);f.advance();
  const r=await f.run('finish',p);assert.equal(r.skipped,true);assert.ok(!f.drafts.some(d=>d.status==='pending'));
});
test('Samo overjen skrbniški postopek',async()=>{for(const role of ['user',null])assert.equal((await fixture(24,role).run('plan')).error,'Forbidden');});
test('Povezave do Google ocen',()=>{
  for(const url of ['https://g.page/r/ABC_123/review','https://search.google.com/local/writereview?placeid=ABC','https://maps.app.goo.gl/abc'])assert.equal(rules.validReviewLink(url),true);
  for(const url of ['','http://g.page/r/ABC/review','https://g.page.other.example/r/ABC/review','https://google.com/'])assert.equal(rules.validReviewLink(url),false);
});
test('Pogovor ima osem korakov in ne spremeni drugih nastavitev',()=>{
  assert.equal(questions.length,8);
  assert.deepEqual(profileChanges({name:' Podjetje ',services:'A, B; C, D',smtp_pass:'xxx',auto_send:true,terms_accepted:true,plan:'paid',subscription_status:'active'}, {}, ['reviews','something']),{name:'Podjetje',services:'A\nB\nC\nD',main_services:'A\nB\nC',enabled_features:['reviews']});
  assert.deepEqual(profileChanges({name:'',phone:''},{name:'staro'},null),{});
  assert.throws(()=>profileChanges({phone:'abc'},{},null));
});
test('Izbira modulov in dvoumni odgovori',()=>{
  assert.deepEqual(modulesFromSpeech('Google ocene, ponudbe in računi'),['reviews','offers','invoices']);
  assert.equal(modulesFromSpeech('Vse razen ponudb'),null);
  assert.deepEqual(profileChanges({}, {}, []).enabled_features,['inbox']);
});
