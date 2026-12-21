// Enaka pravila veljajo za ročno pripravo, urnik in preverjanje pred dostavo.
export function validReviewLink(input) {
  if (typeof input !== 'string' || input.length > 1024 || /[\s<>"\\]/.test(input)) return false;
  try {
    const u = new URL(input);
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return false;
    if (u.hostname === 'g.page') return /^\/(?:r\/)?[\w-]+\/review\/?$/.test(u.pathname);
    if (u.hostname === 'search.google.com') return u.pathname === '/local/writereview' && !!u.searchParams.get('placeid');
    if (u.hostname === 'maps.app.goo.gl') return /^\/[\w-]+\/?$/.test(u.pathname);
    if (u.hostname === 'goo.gl') return /^\/maps\/[\w-]+\/?$/.test(u.pathname);
    return /^(?:www\.|maps\.)?google\.(?:com|si|hr|rs|at|it|de)$/.test(u.hostname) && /^\/maps\/.+/.test(u.pathname);
  } catch { return false; }
}

export function reviewIssue(b, lead, scheduled = false) {
  if (!b?.id || !lead?.id || lead.business_id !== b.id || lead.status !== 'converted') return 'Delo najprej zaključite s premikom v fazo »Stranka«. ';
  if (lead.consent_email !== true || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(lead.email || '')) return 'Preverite naslov in soglasje za e-pošto.';
  if (!validReviewLink(b.google_review_link)) return 'Vnesite veljavno povezavo do Google ocen.';
  const trial = b.subscription_status === 'trialing' && Date.parse(b.trial_ends_at) > Date.now();
  if (!trial && (b.subscription_status !== 'active' || b.pillar_reviews !== true)) return 'Modul Google ocene ni aktiven.';
  if (scheduled && (b.is_demo || lead.is_demo || b.review_requests_enabled !== true ||
      (b.enabled_features?.length && !b.enabled_features.includes('reviews')))) return 'Samodejna priprava ni vključena.';
  return '';
}

export const reviewDelay = b => [2,24,72].includes(Number(b.review_request_delay_hours)) ? Number(b.review_request_delay_hours) : 24;

export const reviewAutomatic = b => b.review_requests_enabled === true && b.auto_send?.review_request === true &&
  b.auto_send?.review_opt_in_v2 === true && b.subscription_status === 'active' && b.pillar_reviews === true &&
  b.email_provider === 'smtp' && !!b.smtp_host && !!b.smtp_user && !!b.smtp_pass && !b.is_demo;

export function alreadyAsked(rows, now = Date.now()) {
  return rows.some(d => ['pending','approved','flagged_for_review'].includes(d.status) ||
    (d.status === 'sent' && Date.parse(d.sent_at || d.created_date) > now - 60 * 86400000));
}

export async function makeReview(sr, b, lead, scheduled = false) {
  const error = reviewIssue(b,lead,scheduled);
  if (error) return {error};
  const query = { business_id:b.id, lead_id:lead.id, pillar:'review_request' };
  const existing = await sr.DraftMessage.filter(query, '-created_date', 500);
  if (alreadyAsked(existing)) return {duplicate:true,error:'Prošnja že čaka na pregled ali je bila poslana v zadnjih 60 dneh.'};
  const owner = b.owner_email || b.created_by;
  const draft = await sr.DraftMessage.create({
    ...query, channel:'email', status:'pending', subject:'Kako je potekalo sodelovanje z nami?',
    body:'Pozdravljeni,\n\nhvala, da ste nas izbrali. Kako je potekalo sodelovanje z nami? Vaše iskreno mnenje nam pomaga izboljšati delo.\n\nSvojo izkušnjo lahko delite na Googlu:\n' + b.google_review_link,
    scheduled_at:new Date().toISOString(), reviewer_notes:scheduled ? 'Pripravljeno po zaključenem delu.' : 'Ročna prošnja za oceno.',
    created_by:b.created_by || owner, owner_email:owner, is_demo:!!(lead.is_demo || b.is_demo)
  });
  return {success:true,draft};
}
