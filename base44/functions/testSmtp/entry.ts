import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import nodemailer from 'npm:nodemailer@6.9.9';
import { openMailbox } from '../../shared/secretBox.js'; // 2026-11-12: gesla v bazi šifrirana
import { imapConnect } from '../../shared/imap.js';

// Preizkus pošilja le na isti povezani predal. Preverjanje prejema nikoli ne pošilja.
const ownsBusiness = (user, business) => {
  if (!user || !business) return false;
  if (user.role === 'admin') return true;
  return (!!user.id && business.created_by_id === user.id)
    || (!!user.email && business.created_by === user.email)
    || (!!user.email && !!business.owner_email && business.owner_email === user.email);
};

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(() => null);
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const { business_id } = body;
    if (!business_id) return Response.json({ error: 'business_id manjka' }, { status: 400 });

    const businesses = await base44.asServiceRole.entities.Business.filter({ id: business_id });
    const business = await openMailbox(businesses[0]);
    if (!business) return Response.json({ error: 'Podjetje ni najdeno' }, { status: 404 });
    if (!ownsBusiness(user, business)) return Response.json({ error: 'Nimate dostopa do tega podjetja.', code: 'FORBIDDEN' }, { status: 403 });
    if (business.is_demo) return Response.json({ error: 'Testni profil nima dostopa do pošiljanja.' }, { status: 403 });
    const to = String(business.smtp_user || '').toLowerCase().trim();
    if (!/^[^\s@,;<>"\\]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(to)
      || String(business.smtp_from_email || to).toLowerCase().trim() !== to
      || (body.to_email && body.to_email !== to)) {
      return Response.json({ error: 'Preizkus je mogoč samo na naslov povezanega predala.' }, { status: 400 });
    }
    const canRead = business.imap_enabled && business.imap_host && business.imap_pass &&
      String(business.imap_user || '').toLowerCase().trim() === to;
    if (body.action === 'check') {
      if (!canRead || typeof body.test_id !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(body.test_id)) {
        return Response.json({ error: 'Za preverjanje potrebujete isti predal IMAP in veljavno oznako preizkusa.' }, { status: 400 });
      }
      let client;
      try {
        client = await imapConnect({ host: business.imap_host, port: Number(business.imap_port) || 993, user: business.imap_user, pass: business.imap_pass, timeoutMs: 8000, socketTimeoutMs: 10000 });
        await client.cmd(['EXAMINE "INBOX"']);
        const ids = await client.uidSearch('HEADER Message-ID "aristotel-test-' + body.test_id + '@' + to.split('@')[1] + '"');
        return Response.json({ success: true, received: ids.length > 0 });
      } catch {
        return Response.json({ error: 'Prejema trenutno ni mogoče preveriti. Sporočila ne pošiljajte znova.' });
      } finally { if (client) await client.logout().catch(() => {}); }
    }
    if (body.action !== 'send' || body.to_email !== to) {
      return Response.json({ error: 'Potrdite preizkus na naslov povezanega predala.' }, { status: 400 });
    }
    if (business.email_provider !== 'smtp') {
      return Response.json({ error: 'Test je na voljo samo za ponudnika SMTP. Izberite SMTP in izpolnite nastavitve.' }, { status: 400 });
    }
    const missing = ['smtp_host', 'smtp_user', 'smtp_pass'].filter((k) => !business[k]);
    if (missing.length) {
      return Response.json({ error: `Manjkajo SMTP nastavitve: ${missing.map((k) => ({ smtp_host: 'gostitelj', smtp_user: 'uporabniško ime', smtp_pass: 'geslo' })[k]).join(', ')}. Vsako polje shranite tako, da kliknete izven njega.` }, { status: 400 });
    }
    const port = Number(business.smtp_port) || 587;
    const enc = business.smtp_encryption || 'starttls';
    const transporter = nodemailer.createTransport({
      host: business.smtp_host,
      port,
      secure: enc === 'ssl_tls' || port === 465,
      requireTLS: !(enc === 'ssl_tls' || port === 465),
      auth: { user: business.smtp_user, pass: business.smtp_pass },
      connectionTimeout: 15000,
      greetingTimeout: 15000,
      socketTimeout: 20000,
    });

    const id = crypto.randomUUID();
    const updateStatus = async (status, error) => {
      await base44.asServiceRole.entities.Business.update(business.id, {
        email_last_health_check_at: new Date().toISOString(),
        email_last_health_check_status: status, email_last_health_check_error: error,
      }).catch(() => {});
    };
    try {
      await transporter.verify();
      const info = await transporter.sendMail({
        from: { name: 'Aristotel AI', address: to }, to, envelope: { from: to, to: [to] },
        messageId: '<aristotel-test-' + id + '@' + to.split('@')[1] + '>',
        subject: 'Preizkus Aristotel AI', text: 'Preizkus Aristotel AI',
      });
      if (!info.accepted?.length) throw new Error();
    } catch {
      const error = 'Sprejema sporočila na strežniku SMTP ni mogoče potrditi. Preverite predal pred novim poskusom.';
      await updateStatus('error', error);
      return Response.json({ success: false, error });
    } finally { transporter.close?.(); }
    await updateStatus('ok', '');
    return Response.json({ success: true, sent_to: to, test_id: id, can_check: !!canRead });
  } catch {
    return Response.json({ error: 'Preizkusa ni bilo mogoče dokončati.' }, { status: 500 });
  }
});
