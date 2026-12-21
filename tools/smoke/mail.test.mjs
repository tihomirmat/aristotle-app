// Run from the project root with node --test tools/smoke/mail.test.mjs.
// Executes the local handlers in a VM. SDK, network, storage and mail all use test doubles.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import vm from 'node:vm';

function setup(name, options = {}) {
  const box = { id: 'b', created_by_id: 'owner', name: 'Test', pillar_leads: true, pillar_offers: true,
    email_provider: 'smtp', smtp_host: 'smtp.example.invalid', smtp_user: 'mail@example.invalid', smtp_pass: 'test',
    ...options.business };
  const draft = { id: 'd', business_id: 'b', created_by_id: 'owner', lead_id: 'l', status: 'approved', body: 'Test', pillar: 'manual', ...options.draft };
  const rows = { Invoice: options.invoices || [], Business: [box], DraftMessage: [draft], Lead: [{ id:'l', business_id:'b', email:'example@example.invalid', consent_email:true, ...options.lead }],
    OfferGeneration: [{ id:'o', business_id:'b', output_pdf_url:'https://files.example.invalid/sample.pdf', ...options.offer }] };
  const writes = [], sent = [], platform = [], uploads = [];
  const entities = new Proxy({}, { get: (_,kind) => ({
    filter: async (q) => (rows[kind] || []).filter(r => Object.keys(q).every(k => r[k] === q[k])),
    update: async (id, fields) => { writes.push({ kind, id, fields }); },
    create: async (fields) => { writes.push({ kind, fields }); return {id:'new', ...fields}; },
  }) });
  class Zip {
    file(filename) { uploads.push(filename); }
    async generateAsync(){ return new Uint8Array([1]); }
  }
  const client = { auth:{ me:async () => options.guest ? null : {id:options.user || 'owner'} }, asServiceRole:{
    entities, functions:{ invoke:async () => ({}) }, integrations:{ Core:{ SendEmail:async o => platform.push(o), UploadPrivateFile:async () => ({file_uri:'private/test'}), CreateFileSignedUrl:async () => ({ signed_url:'https://files.example.invalid/limited' }) } }
  }};
  let handler;
  const context = { Response, URL, AbortSignal, TextEncoder, File, Blob, Uint8Array, crypto:webcrypto,
    Deno:{ env:{get:()=>''}, serve:fn => { handler=fn; } }, createClientFromRequest:()=>client, openMailbox:async v=>v,
    hasHtml:()=>false, htmlToText:v=>v, emailifyHtml:v=>v, JSZip:Zip,
    allRecords:async (entity,query) => { if(options.exportError) throw Error('read'); return entity.filter(query); },
    fetch:async () => new Response('PDF', {status:options.fileError ? 404 : 200}),
    nodemailer:{ createTransport:cfg=>({ sendMail:async mail=>{ if(cfg.streamTransport) return {message:'test'}; sent.push({cfg,mail}); return {}; } }) }
  };
  const source = readFileSync('base44/functions/'+name+'/entry.ts','utf8').replace(/^import .*$/gm,'');
  vm.runInNewContext(source + (name==='dataExport' ? '\nglobalThis.pure = {cell, clean};' : ''),context);
  async function run(body={draft_id:'d'}) {
    const response = await handler({method:'POST',json:async()=>body});
    const result = await response.json();
    assert.equal(platform.length,0);
    return { status:response.status, result };
  }
  return {run,writes,sent,uploads,pure:context.pure};
}

for (const [label, opts, code] of [
  ['odklopljen SMTP',{business:{email_provider:'platform'}},'SMTP_REQUIRED'],
  ['manjkajoči predal kampanje',{draft:{mailbox_id:'missing'}},'MAILBOX_UNAVAILABLE'],
  ['nedostopna priponka',{draft:{attachments:[{url:'https://files.example.invalid/f'}]},fileError:true},'ATTACHMENT_UNAVAILABLE'],
  ['brez privolitve',{lead:{consent_email:false}},'no consent_email'],
  ['odjava',{lead:{status:'unsubscribed'}},'unsubscribed']
]) test(label,async()=>{
  const t=setup('sendApprovedDraft',opts); const {result}=await t.run();
  assert.equal(result.code || result.reason,code); assert.equal(t.sent.length,0);
});
test('identiteta je obvezna',async()=>{
  const t=setup('sendApprovedDraft',{guest:true}); assert.equal((await t.run({data:{id:'d'}})).status,401); assert.equal(t.writes.length,0);
});
test('drug uporabnik nima dostopa',async()=>{
  const t=setup('sendApprovedDraft',{user:'other'}); assert.equal((await t.run()).status,403); assert.equal(t.writes.length,0);
});
test('odobren osnutek gre samo enkrat prek SMTP s TLS',async()=>{
  const t=setup('sendApprovedDraft'); const r=await t.run(); assert.equal(r.result.success,true,JSON.stringify(r)); assert.equal(t.sent.length,1); assert.equal(t.sent[0].cfg.requireTLS,true);
});
test('demo ne pošlje ničesar',async()=>{
  const t=setup('sendApprovedDraft',{business:{is_demo:true}}); assert.equal((await t.run()).result.demo,true); assert.equal(t.sent.length,0);
});
for (const [label,opts,status] of [['PDF',{},200],['brez SMTP',{business:{smtp_host:''}},400],['nedostopen dokument',{fileError:true},422],['DOCX',{offer:{output_pdf_url:null,output_docx_url:'https://files.example.invalid/a.docx'}},200]]) test('ponudba '+label,async()=>{
  const t=setup('offerSend',opts); const r=await t.run({business_id:'b',generation_id:'o',to_email:'demo@example.invalid'});
  assert.equal(r.status,status,JSON.stringify(r)); assert.equal(t.sent.length,status===200?1:0);
  if(status===200) assert.equal(t.sent[0].mail.attachments[0].filename,'ponudba.'+label.toLowerCase());
});
for (const consent of [undefined,false,'true',true]) test('soglasje '+typeof consent+' '+String(consent),async()=>{
  const t=setup('leadWebhook'); await t.run({business_id:'b',name:'Test',email:'  NEW@EXAMPLE.INVALID ',consent_email:consent});
  assert.equal(t.writes[0].fields.consent_email,consent===true); assert.equal(t.writes[0].fields.email,'new@example.invalid');
});
test('izvoz izloči tudi gnezdena gesla in zaščiti CSV',()=>{
  const {pure}=setup('dataExport'); assert.equal(JSON.stringify(pure.clean({a:[{name:'ok',smtp_pass:'x',api_key:'x'}]})),'{"a":[{"name":"ok"}]}');
  assert.equal(pure.cell('=1+2'),"'=1+2"); assert.equal(pure.cell(-2),'-2');
});
test('izvoz se ustavi ob nepopolnih podatkih',async()=>{
  const t=setup('dataExport',{exportError:true}); const {result}=await t.run({business_id:'b'});
  assert.match(result.error,/Izvoz ni dokončan/); assert.equal(t.writes.length,0); assert.equal(t.uploads.length,0);
});

const invoice = {id:'a',business_id:'b',status:'captured',received_date:'2026-11-08T11:00:00Z',file_url:'https://files.example.invalid/1',file_name:'racun.pdf'};
const company = {invoice_enabled:true,accountant_email:'accountant@example.invalid'};
const month = {business_id:'b',month:11,year:2026};
test('računi z istim imenom, zasebna povezava in SMTP',async()=>{
  const t=setup('sendMonthlyInvoicePackage',{business:company,invoices:[invoice,{...invoice,id:'b'},{...invoice,id:'c',status:'excluded'}]});
  const r=await t.run(month);
  assert.equal(r.result.results[0].sent,true,JSON.stringify(r));
  assert.equal(t.sent.length,1); assert.equal(t.sent[0].cfg.requireTLS,true);
  assert.equal(new Set(t.uploads).size,2); assert.equal(t.writes.filter(w=>w.kind==='Invoice').length,2);
  assert.equal(t.writes.find(w=>w.kind==='InvoicePackage').fields.zip_file_url,'private:private/test');
  assert.match(t.sent[0].mail.html,/24 ur/); assert.doesNotMatch(JSON.stringify(r),/limited/);
});
for (const [label,opts] of [['brez SMTP',{business:{...company,smtp_pass:''}}],['neberljiva datoteka',{fileError:true}]]) test('računi brez pošiljanja ob napaki — '+label,async()=>{
  const t=setup('sendMonthlyInvoicePackage',{business:company,invoices:[invoice],...opts});
  const r=await t.run(month); assert.ok(r.result.results[0].error); assert.equal(t.sent.length,0); assert.equal(t.writes.length,0);
});
