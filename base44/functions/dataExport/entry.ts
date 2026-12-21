import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import JSZip from 'npm:jszip@3.10.1';
import { allRecords } from '../../shared/campaignMail.js';

// Izvoz vseh podatkov podjetja (varnostna kopija v lasti stranke).
// action 'create'  {business_id}      → ZIP (CSV za Excel + JSON + navodila) v ZASEBNO shrambo, zapis DataExport
// action 'download' {export_id}       → podpisana povezava (velja 5 minut)
// action 'monthly' (urnik / admin)    → za vsa podjetja z monthly_export_enabled !== false: izvoz + e-pošta lastniku
// Gesla, žetoni in ključi se NIKOLI ne izvozijo. Datoteke (PDF računov/ponudb) so v izvozu kot povezave.

const VERSION = 'data-export-2026-12-01';
const INTERNAL_SECRET = Deno.env.get('INTERNAL_FUNCTION_SECRET') || '';
const APP_URL = (Deno.env.get('APP_URL') || 'https://aristotle-smart-growth.base44.app').replace(/\/$/, '');
const KEEP = 3; // koliko zadnjih izvozov hranimo na podjetje

const ownsBusiness = (user, b) => !!user && !!b && (user.role === 'admin' || b.created_by_id === user.id
  || (!!user.email && (b.created_by === user.email || b.owner_email === user.email)));

// Kaj izvozimo (ime datoteke → entiteta)
const ENTITIES = [
  ['stranke', 'Lead'], ['podjetja', 'Company'], ['casovnica', 'Activity'], ['opravila', 'Task'],
  ['ponudbe', 'OfferGeneration'], ['vzorci_ponudb', 'OfferTemplate'], ['racuni', 'Invoice'],
  ['sporocila', 'DraftMessage'], ['termini', 'ConfirmedBooking'], ['predlagani_termini', 'BookingProposal'],
  ['znanje_klepeta', 'KnowledgeBase'], ['pogovori_klepeta', 'ChatbotConversation'], ['naucena_pravila', 'AiLesson'],
  ['kampanje', 'Campaign'], ['kampanje_prejemniki', 'CampaignEnrollment'], ['seznami_naslovov', 'ContactList'],
  ['naslovi_na_seznamih', 'ListContact'], ['naslovi_za_kampanje', 'SendingMailbox'],
];
// Polja, ki se nikoli ne izvozijo (gesla, žetoni, ključi, interno)
const SECRET = /(pass|password|token|secret|_key|api_key|encrypted|refresh|access_token|byok)/i;
const SKIP = new Set(['created_by_id', 'is_sample']);

function clean(rec) {
  if (Array.isArray(rec)) return rec.map(clean);
  if (!rec || typeof rec !== 'object') return rec;
  const out = Object.create(null);
  for (const [k, v] of Object.entries(rec || {})) {
    if (SECRET.test(k) || SKIP.has(k)) continue;
    out[k] = clean(v);
  }
  return out;
}

function cell(v) {
  if (v === null || v === undefined) return '';
  let s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  if (typeof v === 'string' && /^[\s\u0000-\u001f]*[=+@-]/.test(s)) s = "'" + s;
  if (s.length > 30000) s = s.slice(0, 30000) + ' …(skrajšano, celotno v podatki.json)';
  return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

function toCsv(rows) {
  if (!rows.length) return '﻿';
  const keys = [];
  for (const r of rows) for (const k of Object.keys(r)) if (!keys.includes(k)) keys.push(k);
  const first = ['id', 'name', 'email', 'phone', 'status', 'created_date'].filter((k) => keys.includes(k));
  const ordered = [...first, ...keys.filter((k) => !first.includes(k))];
  return '﻿' + [ordered.map(cell).join(';'), ...rows.map((r) => ordered.map((k) => cell(r[k])).join(';'))].join('\r\n');
}

const README = (b, date, counts) => `Varnostna kopija podatkov — ${b.name}
Pripravljeno: ${date}

Vsebina:
- Datoteke .csv odprete v Excelu (ločilo je podpičje, kodiranje UTF-8). Vsaka datoteka je ena vrsta podatkov.
- podatki.json vsebuje vse podatke v celoti (za prenos v drug program).
- Datoteke (PDF ponudb, računi) so navedene kot povezave v stolpcih *_url.
- Gesla e-poštnih predalov, ključi in žetoni NISO v izvozu.

Število zapisov:
${Object.entries(counts).map(([k, n]) => `- ${k}: ${n}`).join('\n')}

To so vaši podatki. Hranite jih varno, ker vsebujejo osebne podatke vaših strank.
`;

async function buildExport(sr, core, business, trigger) {
  const zip = new JSZip();
  const all = { podjetje: clean(business) };
  const counts = {};
  for (const [file, ent] of ENTITIES) {
    let rows;
    try {
      rows = await allRecords(sr[ent], { business_id: business.id });
    } catch {
      throw new Error('Izvoz ni dokončan. Podatkov za ' + file + ' ni bilo mogoče prebrati. Poskusite znova.');
    }
    if (rows.length >= 50000 && (await sr[ent].filter({ business_id: business.id }, '-created_date', 1, rows.length)).length) {
      throw new Error('Izvoz ni dokončan. Število zapisov za ' + file + ' presega omejitev 50.000.');
    }
    rows = rows.map(clean);
    counts[file] = rows.length;
    all[file] = rows;
    zip.file(`${file}.csv`, toCsv(rows));
  }
  zip.file('podjetje.csv', toCsv([all.podjetje]));
  zip.file('podatki.json', JSON.stringify(all, null, 1));
  const date = new Date().toISOString().slice(0, 10);
  zip.file('PREBERI.txt', README(business, date, counts));
  const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  const safe = String(business.name || 'podjetje').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'podjetje';
  const file_name = `kopija-${safe}-${date}.zip`;
  const { file_uri } = await core.UploadPrivateFile({ file: new File([bytes], file_name, { type: 'application/zip' }) });
  const owner = business.owner_email || business.created_by;
  const rec = await sr.DataExport.create({
    business_id: business.id, owner_email: owner, file_uri, file_name, size_bytes: bytes.length, counts, trigger,
    is_demo: !!business.is_demo, created_by: owner,
  });
  // Hrani samo zadnjih KEEP izvozov
  const old = (await sr.DataExport.filter({ business_id: business.id }, '-created_date', 50)).slice(KEEP);
  for (const o of old) await sr.DataExport.delete(o.id).catch(() => {});
  return rec;
}

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const internal = !!INTERNAL_SECRET && body?.internal_secret === INTERNAL_SECRET;
    const user = await base44.auth.me().catch(() => null);
    if (!user && !internal) return Response.json({ error: 'Unauthorized', version: VERSION }, { status: 401 });

    const srEnt = base44.asServiceRole.entities;
    const core = base44.asServiceRole.integrations.Core;
    const action = body.action || 'create';

    if (action === 'monthly') {
      if (!internal && user?.role !== 'admin') return Response.json({ error: 'Samo urnik ali skrbnik.' });
      const businesses = (await srEnt.Business.list('-created_date', 1000)).filter((b) => !b.is_demo && b.onboarding_complete && b.monthly_export_enabled !== false && (b.owner_email || b.created_by));
      const results = [];
      for (const b of businesses) {
        try {
          const rec = await buildExport(srEnt, core, b, 'monthly');
          const to = b.owner_email || b.created_by;
          const total = Object.values(rec.counts || {}).reduce((a, n) => a + n, 0);
          await base44.asServiceRole.integrations.Core.SendEmail({
            to,
            from_name: 'AI Aristotle',
            subject: `Mesečna kopija vaših podatkov je pripravljena — ${b.name}`,
            body: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.55;color:#1f2937;max-width:560px">
<p>Pozdravljeni,</p>
<p>pripravili smo mesečno varnostno kopijo podatkov za <b>${esc(b.name)}</b> (${total} zapisov: stranke, sporočila, ponudbe, računi …).</p>
<p>Iz varnostnih razlogov kopija ni priložena. Prenesete jo v aplikaciji: <b>Nastavitve → Vaši podatki</b>.</p>
<p><a href="${APP_URL}/nastavitve?tab=podatki" style="display:inline-block;background:#f84214;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">Odpri moje podatke</a></p>
<p style="color:#6b7280;font-size:13px">Hranimo zadnje ${KEEP} kopije. Mesečno kopijo lahko izklopite na isti strani.</p>
</div>`,
          });
          results.push({ business_id: b.id, ok: true, size: rec.size_bytes });
        } catch (e) {
          results.push({ business_id: b.id, error: e?.message || String(e) });
        }
      }
      return Response.json({ success: true, results, version: VERSION });
    }

    if (action === 'download') {
      const rec = (await srEnt.DataExport.filter({ id: body.export_id }))[0];
      if (!rec) return Response.json({ error: 'Kopija ne obstaja več.' });
      const b = (await srEnt.Business.filter({ id: rec.business_id }))[0];
      if (!internal && !ownsBusiness(user, b)) return Response.json({ error: 'Nimate dostopa.' });
      const { signed_url } = await base44.asServiceRole.integrations.Core.CreateFileSignedUrl({ file_uri: rec.file_uri, expires_in: 300 });
      return Response.json({ success: true, url: signed_url, file_name: rec.file_name, version: VERSION });
    }

    // create
    const b = (await srEnt.Business.filter({ id: body.business_id }))[0];
    if (!b) return Response.json({ error: 'Podjetje ni najdeno.' });
    if (!internal && !ownsBusiness(user, b)) return Response.json({ error: 'Nimate dostopa.' });
    const rec = await buildExport(srEnt, core, b, 'manual');
    const { signed_url } = await base44.asServiceRole.integrations.Core.CreateFileSignedUrl({ file_uri: rec.file_uri, expires_in: 300 });
    return Response.json({ success: true, export: { id: rec.id, file_name: rec.file_name, size_bytes: rec.size_bytes, counts: rec.counts, created_date: rec.created_date }, url: signed_url, version: VERSION });
  } catch (error) {
    return Response.json({ error: error?.message || String(error), version: VERSION });
  }
});
