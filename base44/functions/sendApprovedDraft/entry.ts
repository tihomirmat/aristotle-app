import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import nodemailer from 'npm:nodemailer@6.9.9';
import { imapConnect, findSentBox } from '../../shared/imap.js'; // kopija v Poslano (imapflow v Deno obvisi)
import { htmlToText, emailifyHtml, hasHtml } from '../../shared/campaignMail.js'; // oblikovano besedilo + podpis predala (2026-11-11b)
import { reviewIssue } from '../../shared/reviewRules.js';
import { openMailbox } from '../../shared/secretBox.js';

const VERSION = 'send-approved-2026-12-21-smtp';

const EMAIL_APP_URL = (Deno.env.get('APP_URL') || 'https://aristotle-smart-growth.base44.app').replace(/\/$/, '');
const EMAIL_FOOTER_COMPANY = Deno.env.get('EMAIL_FOOTER_COMPANY') || 'AI Aristotle';
const EMAIL_FOOTER_ADDRESS = Deno.env.get('EMAIL_FOOTER_ADDRESS') || '';
const escHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const linkify = (s) => s.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#4f46e5;text-decoration:underline">$1</a>');
const textToHtml = (text) => String(text ?? '').replace(/\r/g, '').trim().split(/\n{2,}/).map((block) => {
  const lines = block.split('\n');
  if (lines.length && lines.every((l) => /^\s*[•\-–]\s+/.test(l))) {
    return '<ul style="margin:0 0 16px;padding-left:20px">' + lines.map((l) => '<li style="margin:0 0 4px">' + linkify(escHtml(l.replace(/^\s*[•\-–]\s+/, ''))) + '</li>').join('') + '</ul>';
  }
  return '<p style="margin:0 0 16px">' + linkify(escHtml(block)).replace(/\n/g, '<br>') + '</p>';
}).join('');
const emailButton = (label, url) => `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:8px 0 20px"><tr><td style="background:#4f46e5;border-radius:8px"><a href="${escHtml(url)}" style="display:inline-block;padding:12px 22px;color:#ffffff;font-weight:600;text-decoration:none;font-size:15px">${escHtml(label)}</a></td></tr></table>`;
const emailHtml = ({ brand = 'AI Aristotle', brandSub = '', title = '', bodyHtml = '', cta = null, footerNote = '' }) => `<!doctype html><html lang="sl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escHtml(title || brand)}</title></head>
<body style="margin:0;padding:0;background:#f3f4f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111827">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f4f6"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%">
<tr><td style="padding:0 4px 14px"><table role="presentation" cellspacing="0" cellpadding="0"><tr>
<td style="width:36px;height:36px;background:#4f46e5;border-radius:10px;text-align:center;vertical-align:middle;color:#ffffff;font-weight:700;font-size:18px;line-height:36px">${escHtml(String(brand).trim().charAt(0).toUpperCase() || 'A')}</td>
<td style="padding-left:10px;font-weight:700;font-size:17px;color:#111827">${escHtml(brand)}${brandSub ? `<div style="font-weight:400;font-size:12px;color:#6b7280">${escHtml(brandSub)}</div>` : ''}</td>
</tr></table></td></tr>
<tr><td style="background:#ffffff;border:1px solid #e5e7eb;border-radius:12px;padding:28px 28px 16px;font-size:15px;line-height:1.55">
${title ? `<h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;color:#111827">${escHtml(title)}</h1>` : ''}
${bodyHtml}
${cta ? emailButton(cta.label, cta.url) : ''}
</td></tr>
<tr><td style="padding:16px 8px 0;font-size:12px;line-height:1.5;color:#6b7280;text-align:center">
${escHtml(EMAIL_FOOTER_COMPANY)}${EMAIL_FOOTER_ADDRESS ? ' · ' + escHtml(EMAIL_FOOTER_ADDRESS) : ''} · <a href="${EMAIL_APP_URL}" style="color:#6b7280">${escHtml(EMAIL_APP_URL.replace(/^https?:\/\//, ''))}</a>
${footerNote ? `<div style="margin-top:6px">${footerNote}</div>` : ''}
</td></tr>
</table></td></tr></table></body></html>`;

const INTERNAL_SECRET = Deno.env.get('INTERNAL_FUNCTION_SECRET') || '';
const isInternalCall = (body) => !!INTERNAL_SECRET && body?.internal_secret === INTERNAL_SECRET;
const ownsBusiness = (user, business) => {
  if (!user || !business) return false;
  if (user.role === 'admin') return true;
  return business.created_by_id === user.id
    || (!!user.email && business.created_by === user.email)
    || (!!user.email && !!business.owner_email && business.owner_email === user.email);
};
const isTrialActive = (b) => b?.subscription_status === 'trialing' && !!b.trial_ends_at && new Date(b.trial_ends_at) > new Date();
const isTrialExpired = (b) => b?.subscription_status === 'trialing' && !!b.trial_ends_at && new Date(b.trial_ends_at) <= new Date();
const hasModule = (b, pillarKey) => !!b && (isTrialActive(b) || b[pillarKey] === true);

const APP_ID = '69fb8760fa0b118b8a291e26';
const APP_URL = (Deno.env.get('APP_URL') || 'https://aristotle-smart-growth.base44.app').replace(/\/$/, '');

async function unsubscribeToken(leadId) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(INTERNAL_SECRET || 'no-secret'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(leadId));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const draftId = body.draft_id || body.data?.id;
    if (!draftId) {
      return Response.json({ error: 'draft_id is required' }, { status: 400 });
    }
    const internal = isInternalCall(body);
    let user = null;
    if (!internal) {
      user = await base44.auth.me().catch(() => null);
      if (!user) return Response.json({ error: 'Unauthorized', version: VERSION }, { status: 401 });
    }

    const drafts = await base44.asServiceRole.entities.DraftMessage.filter({ id: draftId });
    const draft = drafts[0];
    if (!draft) return Response.json({ error: 'Draft not found' }, { status: 404 });
    if (draft.status !== 'approved') {
      return Response.json({ skipped: true, reason: `status is ${draft.status}` });
    }

    const [leads, businesses] = await Promise.all([
      base44.asServiceRole.entities.Lead.filter({ id: draft.lead_id }),
      base44.asServiceRole.entities.Business.filter({ id: draft.business_id }),
    ]);
    const lead = leads[0];
    const business = await openMailbox(businesses[0]); // gesla odšifrirana samo v pomnilniku
    if (!lead) return Response.json({ error: 'Lead not found' }, { status: 404 });
    if (!business) return Response.json({ error: 'Business not found' }, { status: 404 });

    if (user && !ownsBusiness(user, business)) {
      return Response.json({ error: 'Nimate dostopa do tega podjetja.', code: 'FORBIDDEN' }, { status: 403 });
    }
    if (lead.business_id !== draft.business_id) {
      await base44.asServiceRole.entities.DraftMessage.update(draftId, { status: 'failed', reviewer_notes: 'Varnostna zavrnitev: stranka ne pripada podjetju osnutka.' });
      return Response.json({ error: 'Lead/business mismatch', code: 'FORBIDDEN' }, { status: 403 });
    }
    const draftCreator = String(draft.created_by || '');
    const draftCreatorId = String(draft.created_by_id || '');
    const trustedCreator = draftCreatorId.startsWith('service_') || draftCreator.startsWith('service+')
      || (!!business.created_by_id && draftCreatorId === business.created_by_id)
      || (!!business.created_by && draftCreator === business.created_by)
      || (!!business.owner_email && draftCreator === business.owner_email);
    if (!trustedCreator) {
      await base44.asServiceRole.entities.DraftMessage.update(draftId, { status: 'failed', reviewer_notes: 'Varnostna zavrnitev: osnutek ni bil ustvarjen s strani lastnika podjetja.' });
      return Response.json({ error: 'Draft origin not trusted', code: 'FORBIDDEN' }, { status: 403 });
    }
    // Testni (demo) podatki: nikoli ne pošiljamo zares, tok pa se obnaša kot pri pravem pošiljanju.
    if (business.is_demo || lead.is_demo || draft.is_demo) {
      const nowDemo = new Date().toISOString();
      await base44.asServiceRole.entities.DraftMessage.update(draftId, { status: 'sent', sent_at: nowDemo, reviewer_notes: 'Testni podatki: sporočilo ni bilo zares poslano.' });
      await base44.asServiceRole.entities.Lead.update(lead.id, { last_contacted_at: nowDemo, status: lead.status === 'new' ? 'contacted' : lead.status });
      return Response.json({ success: true, demo: true, draft_id: draftId });
    }
    const PILLAR_MODULE = { reactivation: 'pillar_reactivation', review_request: 'pillar_reviews', referral_ask: 'pillar_reviews', web_form_lead: 'pillar_leads', chatbot_handoff: 'pillar_leads', booking_proposal: 'pillar_leads', campaign: 'pillar_reactivation', manual: 'pillar_leads' };
    if (isTrialExpired(business) || !hasModule(business, PILLAR_MODULE[draft.pillar] || 'pillar_reactivation')) {
      await base44.asServiceRole.entities.DraftMessage.update(draftId, { status: 'failed', reviewer_notes: 'Modul ni aktiven (preizkus končan ali modul ni kupljen). Aktivirajte naročnino v Nastavitve → Naročnina.' });
      return Response.json({ skipped: true, reason: 'module_locked', code: 'MODULE_LOCKED', error: 'Modul ni aktiven. Aktivirajte naročnino za nadaljevanje.' }, { status: 402 });
    }

    if (typeof lead.email !== 'string' || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(lead.email)) {
      await base44.asServiceRole.entities.DraftMessage.update(draftId, { status: 'failed', reviewer_notes: 'Lead has no email address.' });
      return Response.json({ skipped: true, reason: 'no lead email' });
    }
    if (lead.consent_email !== true) {
      await base44.asServiceRole.entities.DraftMessage.update(draftId, { status: 'skipped', reviewer_notes: 'Lead did not consent to email.' });
      return Response.json({ skipped: true, reason: 'no consent_email' });
    }
    if (lead.status === 'unsubscribed') {
      await base44.asServiceRole.entities.DraftMessage.update(draftId, { status: 'skipped', reviewer_notes: 'Lead is unsubscribed.' });
      return Response.json({ skipped: true, reason: 'unsubscribed' });
    }

    if (business.subscription_status === 'trialing') {
      const remaining = business.trial_sends_remaining ?? 20;
      if (remaining <= 0) {
        await base44.asServiceRole.entities.DraftMessage.update(draftId, { status: 'failed', reviewer_notes: 'Dosegli ste mejo poslanih sporočil v preizkusu (20). Aktivirajte naročnino za nadaljevanje.' });
        return Response.json({ skipped: true, reason: 'trial_sends_exhausted', code: 'TRIAL_SENDS_EXHAUSTED', error: 'Dosegli ste mejo poslanih sporočil v preizkusu (20). Aktivirajte naročnino za nadaljevanje.' }, { status: 402 });
      }
    }

    if (draft.pillar === 'review_request') {
      const problem = reviewIssue(business, lead) || (!String(draft.body || '').includes(business.google_review_link) ? 'Preverite povezavo do ocen v osnutku.' : '');
      const previous = await base44.asServiceRole.entities.DraftMessage.filter({ business_id: business.id, lead_id: lead.id, pillar:'review_request', status:'sent' }, '-sent_at', 1);
      const recent = previous.some(d => Date.parse(d.sent_at || d.created_date) > Date.now() - 60 * 86400000);
      if (problem || recent) {
        const reason = problem || 'Prošnja je bila poslana v zadnjih 60 dneh.';
        await base44.asServiceRole.entities.DraftMessage.update(draftId,{status:'skipped', reviewer_notes:reason});
        return Response.json({skipped:true,reason});
      }
    }

    const MARKETING = ['reactivation', 'review_request', 'referral_ask', 'campaign'].includes(draft.pillar);
    const threadReply = !MARKETING && ['email', 'campaign'].includes(lead.source) && !!lead.email_message_id;
    // Ločen predal za kampanje: sporočilo kampanje gre s predala kampanje; odgovor osebi, ki je odgovorila na kampanjo, z istega predala.
    const mailboxId = draft.mailbox_id || (!MARKETING ? lead.reply_mailbox_id : null);
    const stopSend = async (reason, error) => {
      await base44.asServiceRole.entities.DraftMessage.update(draftId, { status: 'failed', reviewer_notes: error });
      return Response.json({ success: false, code: reason, error });
    };
    const campaignMailbox = mailboxId ? await openMailbox((await base44.asServiceRole.entities.SendingMailbox.filter({ id: mailboxId, business_id: business.id }))[0]) : null;
    if (mailboxId && (!campaignMailbox || campaignMailbox.business_id !== business.id || campaignMailbox.status === 'error' || !campaignMailbox.email || !campaignMailbox.smtp_host || !campaignMailbox.smtp_pass || campaignMailbox.is_demo)) {
      return stopSend('MAILBOX_UNAVAILABLE', 'Izbrani predal ni na voljo. Preverite nastavitve predala za kampanje.');
    }
    if (campaignMailbox) {
      Object.assign(business, {
        email_provider: 'smtp', smtp_host: campaignMailbox.smtp_host, smtp_port: campaignMailbox.smtp_port, smtp_user: campaignMailbox.email, smtp_pass: campaignMailbox.smtp_pass,
        smtp_encryption: campaignMailbox.smtp_encryption, smtp_from_email: campaignMailbox.email, smtp_from_name: campaignMailbox.from_name || business.smtp_from_name,
        imap_enabled: !!campaignMailbox.imap_enabled, imap_host: campaignMailbox.imap_host, imap_port: campaignMailbox.imap_port, imap_user: campaignMailbox.email, imap_pass: campaignMailbox.imap_pass,
      });
    }
    if (business.email_provider !== 'smtp' || !business.smtp_host || !business.smtp_user || !business.smtp_pass) {
      return stopSend('SMTP_REQUIRED', 'Pred pošiljanjem povežite svoj predal SMTP v Nastavitvah pod Povezave.');
    }
    if (draft.offer_generation_id) {
      const [offer] = await base44.asServiceRole.entities.OfferGeneration.filter({ id: draft.offer_generation_id, business_id: business.id });
      if (!offer || offer.business_id !== business.id) return stopSend('OFFER_UNAVAILABLE', 'Ponudba ni na voljo.');
    }
    // Podpis: HTML podpis predala za kampanje (lahko z logotipom) ali podpis podjetja.
    const sigHtml = campaignMailbox && hasHtml(campaignMailbox.signature_html) ? emailifyHtml(campaignMailbox.signature_html) : '';
    const signature = sigHtml ? `\n\n${htmlToText(sigHtml)}` : business.email_signature ? `\n\n${business.email_signature}` : `\n\nLep pozdrav,\n${business.name}`;
    // Oblikovano besedilo kampanje (slike, povezave) — samo, če osnutka v aplikaciji niso spremenili.
    const richBody = hasHtml(draft.body_html) && htmlToText(draft.body_html).replace(/\s+/g, ' ').trim() === String(draft.body || '').replace(/\s+/g, ' ').trim() ? emailifyHtml(draft.body_html) : '';
    // AI pogosto sam doda »Lep pozdrav, Ime« — odreži ga, ker spodaj vedno dodamo podpis podjetja (sicer je podpis dvojen).
    {
      const lines = String(draft.body || '').replace(/\s+$/, '').split('\n');
      const from = Math.max(0, lines.length - 5);
      for (let i = lines.length - 1; i >= from; i--) {
        if (/^\s*(lep pozdrav|lepo pozdravljeni|s spoštovanjem|hvala in lep pozdrav|lp|pozdrav)\s*[,.!]?\s*$/i.test(lines[i])) { draft.body = lines.slice(0, i).join('\n').replace(/\s+$/, ''); break; }
      }
    }
    const unsubUrl = `${APP_URL}/api/apps/${APP_ID}/functions/unsubscribe?lead=${encodeURIComponent(lead.id)}&t=${await unsubscribeToken(lead.id)}`;
    const footer = MARKETING ? `\n\n---\nČe teh sporočil ne želite več prejemati, se lahko odjavite tukaj: ${unsubUrl}\nali odgovorite na to sporočilo z besedo »Odjava«.` : '';
    const attachList = draft.attachments ?? [];
    const attachments = [];
    if (!Array.isArray(attachList) || attachList.length > 5) return stopSend('ATTACHMENT_LIMIT', 'Preverite priponke. Dovoljenih je največ pet.');
    for (const a of attachList) {
      try {
        if (!a?.url || new URL(a.url).protocol !== 'https:') throw new Error();
        const r = await fetch(a.url, { signal: AbortSignal.timeout(15000), redirect: 'error' });
        if (!r.ok) throw new Error();
        const content = new Uint8Array(await r.arrayBuffer());
        if (!content.length) throw new Error();
        attachments.push({ filename: String(a.name || 'priloga.pdf'), content, contentType: r.headers.get('content-type') || 'application/pdf' });
      } catch {
        return stopSend('ATTACHMENT_UNAVAILABLE', 'Priponke ni mogoče prebrati. Sporočilo ni bilo poslano.');
      }
    }
    const fullBody = (draft.body || '') + signature + footer;
    const contentHtml = richBody || sigHtml
      ? `${richBody || textToHtml(draft.body || '')}<div style="margin-top:16px">${sigHtml || textToHtml(signature)}</div>`
      : textToHtml((draft.body || '') + signature);
    const personalHtml = `<!doctype html><html lang="sl"><head><meta charset="utf-8"></head><body style="margin:0;padding:16px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.55;color:#111827">${contentHtml}</body></html>`;
    const fullHtml = !MARKETING ? personalHtml : emailHtml({
      brand: business.name,
      brandSub: business.phone ? String(business.phone) : '',
      title: '',
      bodyHtml: contentHtml,
      footerNote: `Če teh sporočil ne želite več prejemati, se lahko <a href="${escHtml(unsubUrl)}" style="color:#6b7280">odjavite tukaj</a> ali odgovorite na to sporočilo z besedo »Odjava«.`,
    });
    const origSubject = String(lead.email_subject || '').trim();
    const subject = threadReply && origSubject ? (/^(re|odg|odgovor)\s*:/i.test(origSubject) ? origSubject : `Re: ${origSubject}`) : (draft.subject || '(brez zadeve)');
    const threadHeaders = threadReply ? { inReplyTo: lead.email_message_id, references: [lead.email_message_id] } : {};

    let sendError = null;
    {
      const transporter = nodemailer.createTransport({
        host: business.smtp_host,
        port: Number(business.smtp_port) || 587,
        secure: business.smtp_encryption === 'ssl_tls' || Number(business.smtp_port) === 465,
        requireTLS: !(business.smtp_encryption === 'ssl_tls' || Number(business.smtp_port) === 465),
        connectionTimeout: 15000,
        auth: { user: business.smtp_user, pass: business.smtp_pass },
      });
      const fromAddr = business.smtp_from_email || business.smtp_user;
      const mailOpts = {
        from: `"${(business.smtp_from_name || business.name).replace(/"/g, '')}" <${fromAddr}>`,
        to: lead.email,
        subject,
        text: fullBody,
        html: fullHtml,
        ...(attachments.length ? { attachments } : {}),
        ...threadHeaders,
      };
      let raw = null;
      try {
        const composer = nodemailer.createTransport({ streamTransport: true, buffer: true });
        raw = (await composer.sendMail(mailOpts)).message;
      } catch { raw = null; }
      if (raw) {
        await transporter.sendMail({ envelope: { from: fromAddr, to: [lead.email] }, raw }).catch((e) => { sendError = e.message; return null; });
      } else {
        await transporter.sendMail(mailOpts).catch((e) => { sendError = e.message; return null; });
      }
      if (!sendError && raw && business.imap_enabled && business.imap_host && business.imap_user && business.imap_pass) {
        try {
          const c = await imapConnect({ host: business.imap_host, port: Number(business.imap_port) || 993, user: business.imap_user, pass: business.imap_pass, timeoutMs: 10000 });
          try { const sent = findSentBox(await c.list()); if (sent) await c.append(sent.path, raw, ['\\Seen']); } finally { await c.logout(); }
        } catch { /* ignore */ }
      }
    }

    if (sendError) {
      await base44.asServiceRole.entities.DraftMessage.update(draftId, { status: 'failed', reviewer_notes: `Pošiljanje ni uspelo: ${sendError}` });
      await base44.asServiceRole.entities.UsageLog.create({ business_id: business.id, date: new Date().toISOString().split('T')[0], pillar: draft.pillar, feature: 'email_send', subfeature: 'failed', model: 'none', input_tokens: 0, output_tokens: 0, cost_eur: 0, is_demo: draft.is_demo || false });
      return Response.json({ success: false, error: sendError });
    }

    const now = new Date().toISOString();
    if (campaignMailbox) {
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Ljubljana' }).format(new Date());
      await base44.asServiceRole.entities.SendingMailbox.update(campaignMailbox.id, {
        sent_date: today, sent_today: (campaignMailbox.sent_date === today ? Number(campaignMailbox.sent_today) || 0 : 0) + 1,
        total_sent: (Number(campaignMailbox.total_sent) || 0) + 1, ...(campaignMailbox.first_send_at ? {} : { first_send_at: now }),
      }).catch(() => null);
    }
    if (business.subscription_status === 'trialing') {
      await base44.asServiceRole.entities.Business.update(business.id, { trial_sends_remaining: Math.max(0, (business.trial_sends_remaining ?? 20) - 1) });
    }
    await Promise.all([
      base44.asServiceRole.entities.DraftMessage.update(draftId, { status: 'sent', sent_at: now }),
      base44.asServiceRole.entities.Lead.update(lead.id, { last_contacted_at: now, status: lead.status === 'new' ? 'contacted' : lead.status }),
      ...(draft.offer_generation_id ? [base44.asServiceRole.entities.OfferGeneration.update(draft.offer_generation_id, { offer_status: 'sent' }).catch(() => null)] : []),
      base44.asServiceRole.entities.UsageLog.create({ business_id: business.id, date: now.split('T')[0], pillar: draft.pillar, feature: 'email_send', subfeature: 'sent', model: 'none', input_tokens: 0, output_tokens: 0, cost_eur: 0, is_demo: draft.is_demo || false }),
    ]);

    return Response.json({ success: true, draft_id: draftId, sent_to: lead.email });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});