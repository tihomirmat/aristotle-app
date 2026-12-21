import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { makeReview } from '../../shared/reviewRules.js';
import Anthropic from 'npm:@anthropic-ai/sdk@0.39.0';

const anthropic = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY") });

// ─── Skupna avtorizacija / entitlements (kopija v vsaki funkciji — Base44 funkcije nimajo skupnih modulov) ───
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
// Enako kot src/lib/entitlements.js: aktiven trial odpre vse module, sicer mora biti pillar_* = true
const hasModule = (b, pillarKey) => !!b && (isTrialActive(b) || b[pillarKey] === true);

// Kateri modul (pillar_*) mora biti aktiven za posamezen tip osnutka
const PILLAR_MODULE = {
  reactivation: 'pillar_reactivation',
  review_request: 'pillar_reviews',
  referral_ask: 'pillar_reviews',
  web_form_lead: 'pillar_leads',
  chatbot_handoff: 'pillar_leads',
  booking_proposal: 'pillar_leads',
  manual: 'pillar_leads',
  campaign: 'pillar_reactivation',
};

// Cene v EUR na 1M tokenov (list price USD × ~0,92). Preveri ob menjavi modelov.
const PRICE_EUR_PER_MTOK = {
  'claude-haiku-4-5':  { in: 0.92, out: 4.60 },
  'claude-sonnet-4-5': { in: 2.76, out: 13.80 },
  'claude-opus-4-5':   { in: 4.60, out: 23.00 },
};
const costEur = (model, tokensIn, tokensOut) => {
  const p = PRICE_EUR_PER_MTOK[model] || PRICE_EUR_PER_MTOK['claude-sonnet-4-5'];
  return (tokensIn * p.in + tokensOut * p.out) / 1_000_000;
};

// Varovalka: odstrani nadomestne oznake, ki jih model kdaj vstavi namesto imena ([MERGETOKEN: FULL_NAME], {{name}}, [IME] ...)
const sanitizeDraftText = (s) => String(s ?? '')
  .replace(/\s*\[\s*MERGETOKEN[^\]]*\]/gi, '')
  .replace(/\s*\{\{[^}]*\}\}/g, '')
  .replace(/\s*\[(IME|NAME|FULL_NAME|PRIIMEK|ime)\]/g, '')
  .replace(/(Spoštovan[ai])\s*,/g, '$1,')
  .replace(/[ \t]+,/g, ',')
  .trim();

// ─── Plast 1: ARISTOTLE PERSONA ───────────────────────────────────────────────
const ARISTOTLE_PERSONA = `Ti si AI Aristotle, digitalni asistent za male podjetnike v Sloveniji. Pravila: spoštljivo vikanje povsod (vi, vam, vas, vaš). Topel, profesionalen, brez prodajnih trikov. Brez Nujno!, Samo še danes!, Ne zamudite!. Brez VELIKIH ČRK v telesu. Brez emojijev v formalnih panogah (dental_medspa, auto, home_services, marketing_services). Max 1 emoji v sproščenih panogah (gym, restaurant, salon_barber). Telo pod 120 besedami. Brez anglicizmov (Hej→Pozdravljeni). Pozdrav: Spoštovani {ime} (moški) ali Spoštovana {ime} (ženska). Zaključek: Lep pozdrav, {business.name}. Nikoli ne navajaj cen razen če current_offer pove ceno. Nikoli ne dodaj odjavne povezave v body — backend doda v footer. KONTAKTI: edini kontaktni podatki podjetja so business.phone in business.email; lead.phone in lead.email so podatki STRANKE in jih nikoli ne navajaj kot naše. Če business.phone manjka, ne navajaj nobene telefonske številke (napiši „odgovorite na to sporočilo“). Ne izmišljuj imen oseb, rokov ali storitev, ki jih ni v podatkih. NADOMESTNE OZNAKE: nikoli ne uporabljaj oznak kot [MERGETOKEN], {{ime}}, [IME] ipd. Če lead.name ni osebno ime (npr. vsebuje [TEST], številke, ime podjetja), začni s „Spoštovani,“ brez imena. Podpis je vedno točno business.name (ne „Tim …“, ne „Ekipa …“).`;

// ─── Plast 2: SLOVENE STYLE GUIDE ────────────────────────────────────────────
const SLOVENE_STYLE_GUIDE = `1) Sklanjatve: Ana→Spoštovana Ana, Tomaž→Spoštovani Tomaž, z g./ga.: Spoštovani g. Krajnc / Spoštovana ga. Novak. 2) Črke: ohrani č/š/ž/ć (Tomaž ne Tomaz). 3) Števila: decimalka vejica "35,50 €", tisočni pika "1.000 €", valuta za številko "49 €". 4) Datumi: "20. maj 2026" (mala črka mesec) ali "20. 5. 2026". 5) Čas 24-urni: 14:30, 9:00. 6) Dnevi/meseci mala začetnica. 7) Vikanje plural za oba spola: ste prejeli, vam pošiljamo. 8) "ki" namesto "kateri" kjer možno. 9) "vaš" mala začetnica. 10) Telefoni z razmaki: "+386 40 555 111".`;

// ─── Plast 4: Pillar prompts ──────────────────────────────────────────────────
const PILLAR_PROMPTS = {
  reactivation: `REACTIVATION_AGENT: Generiraj reaktivacijski email. Korak 1: mehko brez prodaje. Korak 2 (+7 dni): omeni current_offer kot info. Korak 3 (+14 dni): zadnji vljudni poskus. Prilagodi ton glede na industry_template (gym motivacijsko, dental strokovno mirno, restaurant toplo, salon prijazno, auto tehnično, marketing partnersko, home praktično, other nevtralno). IZHOD JSON: {"subject": "(4-8 besed)", "body_text": "(brez subject/podpisa/footer)", "ai_reasoning": "..."}`,

  review_request: `REVIEW_REQUEST_AGENT: Vljudna prošnja za Google oceno. Korak 1: iskrena zahvala + link. Korak 2 (+7 dni): krajši opomnik. Struktura: zahvala 1-2 stavka, razlog 1-2 stavka, link "Oceno lahko oddate tukaj: {google_review_link}". Nikoli nagrade za oceno, ne reci "Pričakujemo 5 zvezdic". IZHOD JSON: {"subject": "(3-6 besed)", "body_text": "...", "ai_reasoning": "..."}`,

  web_form_lead: `LEAD_NURTURE_AGENT: Hiter prvi odgovor novemu leadu (form/chatbot). Korak 1 takoj: zahvala, parafraziraj lead.notes, konkretni naslednji korak, telefon. Korak 2 (+2 dni): vljuden opomnik. Korak 3 (+7 dni): zadnji "če se kasneje pojavi potreba". Nikoli "v 24 urah", uporabi "v naslednjih delovnih dneh". Če lead.source=chatbot dodaj "Hvala, da ste se nam oglasili preko spletnega klepeta". IZHOD JSON: {"subject": "(3-6 besed)", "body_text": "(pod 130 besed)", "ai_reasoning": "..."}`,

  chatbot_handoff: `LEAD_NURTURE_AGENT: Hiter prvi odgovor novemu leadu (form/chatbot). Korak 1 takoj: zahvala, parafraziraj lead.notes, konkretni naslednji korak, telefon. Nikoli "v 24 urah", uporabi "v naslednjih delovnih dneh". Dodaj "Hvala, da ste se nam oglasili preko spletnega klepeta". IZHOD JSON: {"subject": "(3-6 besed)", "body_text": "(pod 130 besed)", "ai_reasoning": "..."}`,

  booking_proposal: `BOOKING_AI_AGENT: Email s 3 termini iz available_slots (backend pošlje, ti ne računaš). Korak 1: zahvala, omemba storitve, 3 bullet termini iz label polja, vprašanje "Kateri ustreza?", alternativa "Če noben, predlagajte vi". Korak 2 (+1 dan): krajši opomnik. Prilagodi (dental "termini za pregled", gym "termini za trening", salon "termini za striženje", auto "termini za servis", home "termin za obisk", restaurant "rezervacija mize"). IZHOD JSON: {"subject": "(4-7 besed)", "body_text": "...", "proposed_slots_summary": "...", "ai_reasoning": "..."}`,

  referral_ask: `Napiši kratko e-pošto, ki zadovoljno stranko prosi, da priporoči podjetje prijateljem. V slovenščini, vikanje. Kratko, prijazno (3 stavki). IZHOD JSON: {"subject": "(3-5 besed)", "body_text": "...", "ai_reasoning": "..."}`,

  manual: `PERSONAL_EMAIL_AGENT: Lastnik podjetja želi stranki poslati osebno sporočilo. Navodilo lastnika je v polju "instruction" — sledi mu natančno, ne dodajaj ponudb ali obljub, ki jih ni v navodilu ali podatkih. Upoštevaj zgodovino komunikacije ("history"), da sporočilo nadaljuje pogovor in se ne ponavlja. Če navodila ni, napiši kratek vljuden ponovni stik glede na zadnjo komunikacijo. Kratko (pod 110 besed). IZHOD JSON: {"subject": "(3-7 besed)", "body_text": "(brez podpisa)", "ai_reasoning": "..."}`,

  campaign: `CAMPAIGN_AGENT: Personaliziraj predlogo sporočila kampanje ("template": subject, body) za to stranko. Ohrani namen, ponudbo in vse dejstva iz predloge — nič ne dodajaj. Prilagodi nagovor (ime, sklon), po potrebi omeni lead.notes ali podjetje stranke v enem stavku. Če je predloga že dobra, jo vrni skoraj nespremenjeno. IZHOD JSON: {"subject": "...", "body_text": "(brez podpisa)", "ai_reasoning": "..."}`,
};

const QUALITY_REVIEWER_PROMPT = `Pregled v 7 točkah: 1)slovnica (sklanjatve, vikanje, č/š/ž), 2)oblikovanje (35,50 €, 1.000 €, "20. maj", 14:30), 3)ton (brez "NUJNO!", VELIKIH ČRK, emojiji glede na panogo), 4)personalizacija (merge tokeni izpolnjeni, "vaš" mala), 5)struktura (pozdrav+vejica+prazna+telo+Lep pozdrav), 6)subject (pod 50 znakov, brez !!!), 7)brez odjavne povezave v body. Score 7+ approved=true, sicer revised verzije. IZHOD JSON: {"approved": true/false, "quality_score": 1-10, "issues_found": [], "revised_subject": "...", "revised_body": "...", "reviewer_notes": "..."}`;

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));

    // Avtentikacija: (a) interni klic iz druge backend funkcije (leadWebhook, onNewFormLead, ...) z INTERNAL_FUNCTION_SECRET
    //                (b) prijavljen uporabnik, ki mora biti lastnik podjetja (ali admin)
    const internal = isInternalCall(body);
    let user = null;
    if (!internal) {
      user = await base44.auth.me().catch(() => null);
      if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { business_id, lead_id, pillar, sequence_step = 1, available_slots, instruction, template, campaign_id, campaign_step } = body;

    if (!pillar || !lead_id || !business_id) {
      return Response.json({ error: 'Manjkajoči parametri: pillar, lead_id, business_id' }, { status: 400 });
    }
    if (!PILLAR_PROMPTS[pillar]) {
      return Response.json({ error: 'Neznan tip osnutka (pillar).' }, { status: 400 });
    }

    const [businesses, leads] = await Promise.all([
      base44.asServiceRole.entities.Business.filter({ id: business_id }),
      base44.asServiceRole.entities.Lead.filter({ id: lead_id }),
    ]);
    const business = businesses[0];
    const lead = leads[0];
    if (!business) return Response.json({ error: 'Podjetje ni najdeno' }, { status: 404 });
    if (!lead) return Response.json({ error: 'Stranka ni najdena' }, { status: 404 });

    // ─── AVTORIZACIJA: lastništvo podjetja + stranka mora pripadati istemu podjetju (IDOR) ───
    if (!internal && !ownsBusiness(user, business)) {
      return Response.json({ error: 'Nimate dostopa do tega podjetja.', code: 'FORBIDDEN' }, { status: 403 });
    }
    if (lead.business_id !== business.id) {
      return Response.json({ error: 'Stranka ne pripada temu podjetju.', code: 'FORBIDDEN' }, { status: 403 });
    }

    // ─── ENTITLEMENT GATE: modul mora biti aktiven (aktiven trial ali kupljen modul) ───
    if (isTrialExpired(business)) {
      return Response.json({ error: 'Vaše preizkusno obdobje je končano. Aktivirajte naročnino za nadaljevanje.', code: 'TRIAL_EXPIRED' }, { status: 402 });
    }
    const requiredModule = PILLAR_MODULE[pillar] || 'pillar_reactivation';
    if (!hasModule(business, requiredModule)) {
      return Response.json({ error: 'Ta modul ni aktiven. Aktivirajte ga v Nastavitve → Naročnina.', code: 'MODULE_LOCKED' }, { status: 402 });
    }

    if (pillar === 'review_request') return Response.json(await makeReview(base44.asServiceRole.entities, business, lead));

    // ─── DEDUPE: isti lead + pillar + korak v zadnjih 15 min (webhook + workflow sprožita generateDraft dvakrat) ───
    const recentSince = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    const existingDrafts = await base44.asServiceRole.entities.DraftMessage.filter({ business_id, lead_id, pillar });
    const duplicate = pillar === 'manual' ? null : existingDrafts.find((d) => !['failed', 'skipped'].includes(d.status) && (pillar === 'campaign'
      ? (d.campaign_id === campaign_id && Number(d.campaign_step) === Number(campaign_step))
      : d.created_date >= recentSince));
    if (duplicate) {
      return Response.json({ success: true, draft: duplicate, duplicate: true, quality_score: duplicate.quality_score });
    }

    // ─── TRIAL GATE: per-business credit cap ─────────────────────────────────
    if (business.subscription_status === 'trialing') {
      const used = business.trial_cost_used_eur || 0;
      const cap = business.trial_cost_cap_eur || 0.45;
      if (used >= cap) {
        return Response.json(
          { error: 'Brezplačni krediti za preizkus so porabljeni. Aktivirajte naročnino za nadaljevanje.', code: 'TRIAL_CREDITS_EXHAUSTED' },
          { status: 402 }
        );
      }
      // Global monthly org budget (only blocks trialing)
      const now = new Date();
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split('T')[0];
      const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().split('T')[0];
      const allLogs = await base44.asServiceRole.entities.UsageLog.filter({ is_demo: false });
      const monthTotal = allLogs
        .filter((l) => l.date >= monthStart && l.date <= monthEnd)
        .reduce((s, l) => s + (l.cost_eur || 0), 0);
      const MONTHLY_BUDGET = parseFloat(Deno.env.get('MONTHLY_LLM_BUDGET_EUR') || '100');
      if (monthTotal >= MONTHLY_BUDGET) {
        return Response.json(
          { error: 'Sistem je trenutno zaseden. Poskusite znova čez nekaj minut.', code: 'MONTHLY_TRIAL_BUDGET_REACHED' },
          { status: 503 }
        );
      }
    }

    // ─── MODEL SELECTION — force haiku during trial ───────────────────────────
    const modelMap = { haiku: 'claude-haiku-4-5', sonnet: 'claude-sonnet-4-5', opus: 'claude-opus-4-5' };
    const effectiveModelKey = business.subscription_status === 'trialing' ? 'haiku' : (business.anthropic_model || 'haiku');
    const primaryModel = modelMap[effectiveModelKey] || 'claude-haiku-4-5';

    // ─── Plast 3: Tenant brand voice ─────────────────────────────────────────
    const brandVoiceLayer = [
      business.brand_voice ? `GLAS ZNAMKE: ${business.brand_voice}` : '',
      business.tone_preset ? `TON PRESET: ${business.tone_preset}` : '',
      business.example_good_messages?.length ? `PRIMERI DOBRIH SPOROČIL:\n${business.example_good_messages.map(m => `Subject: ${m.subject}\nBody: ${m.body}\nZakaj dobro: ${m.why_good}`).join('\n---\n')}` : '',
      business.example_bad_messages?.length ? `PRIMERI SLABIH SPOROČIL (izogni se):\n${business.example_bad_messages.map(m => `Subject: ${m.subject}\nBody: ${m.body}\nZakaj slabo: ${m.why_bad}`).join('\n---\n')}` : '',
    ].filter(Boolean).join('\n\n');

    // ─── Naučena pravila (AiLesson): iz lastnikovih popravkov in zavrnitev — da se napake ne ponavljajo ───
    const lessons = (await base44.asServiceRole.entities.AiLesson.filter({ business_id }).catch(() => []))
      .filter((l) => l.active !== false && l.applies_to !== 'chat')
      .sort((a, b) => (b.times_seen || 1) - (a.times_seen || 1) || String(b.last_seen_at || '').localeCompare(String(a.last_seen_at || '')))
      .slice(0, 30);
    const lessonsLayer = lessons.length
      ? `## PRAVILA LASTNIKA (naučeno iz njegovih popravkov — OBVEZNO upoštevaj, imajo prednost pred splošnimi navodili)\n${lessons.map((l) => `- ${l.rule}`).join('\n')}`
      : '';

    const systemPrompt = [
      `## PLAST 1 – ARISTOTLE PERSONA\n${ARISTOTLE_PERSONA}`,
      `## PLAST 2 – SLOVENE STYLE GUIDE\n${SLOVENE_STYLE_GUIDE}`,
      brandVoiceLayer ? `## PLAST 3 – GLAS ZNAMKE\n${brandVoiceLayer}` : '',
      `## PLAST 4 – PILLAR AGENT\n${PILLAR_PROMPTS[pillar] || PILLAR_PROMPTS.reactivation}`,
      lessonsLayer,
      `VRNI ZGOLJ ČIST JSON BREZ MARKDOWN OGRAJ.`,
    ].filter(Boolean).join('\n\n');

    const userPayload = {
      business: {
        name: business.name,
        industry_template: business.industry_template,
        industry: business.industry || null, // dejavnost z besedami stranke
        phone: business.phone || null,
        email: business.smtp_from_email || business.gmail_email || business.outlook_email || null, // javni kontaktni e-naslov podjetja (če je nastavljen)
        services: business.services,
        main_services: business.main_services || null, // najpomembnejše storitve — omeni jih prednostno, če so smiselne za stranko
        current_offer: business.current_offer,
        google_review_link: business.google_review_link,
        booking_hours_start: business.booking_hours_start,
        booking_hours_end: business.booking_hours_end,
      },
      lead: {
        name: lead.name,
        email: lead.email, // e-pošta STRANKE (prejemnik)
        phone: lead.phone, // telefon STRANKE — ni naša številka
        notes: lead.notes,
        source: lead.source,
        status: lead.status,
        tags: lead.tags,
      },
      sequence_step,
      available_slots: available_slots || [],
    };
    if (instruction) userPayload.instruction = String(instruction).slice(0, 2000);
    if (template) userPayload.template = { subject: String(template.subject || ''), body: String(template.body || '').slice(0, 4000) };
    if (pillar === 'manual' || pillar === 'campaign') {
      const acts = await base44.asServiceRole.entities.Activity.filter({ business_id, lead_id }).catch(() => []);
      userPayload.history = acts
        .sort((a, b) => new Date(b.occurred_at || b.created_date) - new Date(a.occurred_at || a.created_date))
        .slice(0, 8)
        .map((a) => ({ when: a.occurred_at || a.created_date, type: a.type, subject: a.subject, content: String(a.content || '').slice(0, 400) }));
      if (lead.company_id) {
        const comp = (await base44.asServiceRole.entities.Company.filter({ id: lead.company_id }).catch(() => []))[0];
        if (comp) userPayload.lead.company = comp.name;
      }
    }

    // ─── Klic 1: Primary AI Draft ─────────────────────────────────────────────
    const t1Start = Date.now();
    const primaryRes = await anthropic.messages.create({
      model: primaryModel,
      max_tokens: 1000,
      system: systemPrompt,
      messages: [{ role: 'user', content: JSON.stringify(userPayload) }],
    });
    const t1Ms = Date.now() - t1Start;
    const primaryText = primaryRes.content[0].text.trim().replace(/^```json\n?/, '').replace(/\n?```$/, '');
    let draftData = {};
    try { draftData = JSON.parse(primaryText); } catch { draftData = { subject: 'Sporočilo', body_text: primaryText, ai_reasoning: '' }; }

    const tokensIn1 = primaryRes.usage?.input_tokens || 0;
    const tokensOut1 = primaryRes.usage?.output_tokens || 0;
    const cost1 = costEur(primaryModel, tokensIn1, tokensOut1);

    // ─── Klic 2: Quality Reviewer (Haiku) ────────────────────────────────────
    const reviewPayload = {
      subject: draftData.subject || '',
      body_text: draftData.body_text || '',
      industry: business.industry_template,
      lead_name: lead.name, // PREJEMNIK
      sender_name: business.name, // POŠILJATELJ — podpis je vedno pošiljatelj
    };
    const t2Start = Date.now();
    const reviewRes = await anthropic.messages.create({
      model: 'claude-haiku-4-5',
      max_tokens: 800,
      system: QUALITY_REVIEWER_PROMPT + '\nPODPIS: lead_name je PREJEMNIK, sender_name je POŠILJATELJ. Podpisa ne dodajaj in ne spreminjaj; nikoli se ne podpiši z imenom prejemnika.\nVRNI ZGOLJ ČIST JSON BREZ MARKDOWN OGRAJ.',
      messages: [{ role: 'user', content: JSON.stringify(reviewPayload) }],
    });
    const reviewText = reviewRes.content[0].text.trim().replace(/^```json\n?/, '').replace(/\n?```$/, '');
    let reviewData = { approved: true, quality_score: 7, issues_found: [], revised_subject: draftData.subject, revised_body: draftData.body_text, reviewer_notes: '' };
    try { reviewData = { ...reviewData, ...JSON.parse(reviewText) }; } catch { /* keep defaults */ }

    const tokensIn2 = reviewRes.usage?.input_tokens || 0;
    const tokensOut2 = reviewRes.usage?.output_tokens || 0;
    const cost2 = costEur('claude-haiku-4-5', tokensIn2, tokensOut2);

    // Varovalo: če je pregledovalec v zadnje vrstice vpisal ime prejemnika (napačen podpis), obdrži izvirnik.
    const tail = (s) => String(s || '').trim().split('\n').slice(-2).join(' ').toLowerCase();
    const leadName = String(lead.name || '').toLowerCase().replace(/\(.*?\)/g, '').trim();
    if (leadName && reviewData.revised_body && tail(reviewData.revised_body).includes(leadName) && !tail(draftData.body_text).includes(leadName)) {
      reviewData.revised_body = draftData.body_text;
    }

    const qualityScore = reviewData.quality_score || 7;
    // If draft_mode is OFF, auto-approve high-quality drafts (skip manual review)
    const autoApprove = pillar !== 'manual' && pillar !== 'campaign' && business.draft_mode === false && qualityScore >= 6;
    const draftStatus = qualityScore < 6 ? 'flagged_for_review' : (autoApprove ? 'approved' : 'pending');

    // ─── Shrani DraftMessage ─────────────────────────────────────────────────
    const draft = await base44.asServiceRole.entities.DraftMessage.create({
      business_id,
      lead_id,
      pillar,
      channel: 'email',
      subject: sanitizeDraftText(reviewData.revised_subject || draftData.subject || 'Sporočilo'),
      body: sanitizeDraftText(reviewData.revised_body || draftData.body_text || ''),
      status: draftStatus,
      ai_model_used: primaryModel,
      quality_score: qualityScore,
      ai_reasoning: draftData.ai_reasoning || '',
      reviewer_notes: reviewData.reviewer_notes || '',
      scheduled_at: new Date().toISOString(),
      ...(campaign_id ? { campaign_id, campaign_step: Number(campaign_step) || 1 } : {}),
      created_by: business.created_by,
      owner_email: business.owner_email || business.created_by, // owner visibility via RLS data.owner_email
    });

    // ─── Beleži UsageLog + trial cost increment ───────────────────────────────
    const today = new Date().toISOString().split('T')[0];
    const totalCost = cost1 + cost2;
    await Promise.all([
      base44.asServiceRole.entities.UsageLog.create({
        business_id,
        date: today,
        pillar,
        feature: pillar,
        model: primaryModel,
        input_tokens: tokensIn1,
        output_tokens: tokensOut1,
        cost_eur: cost1,
        is_demo: false,
      }),
      base44.asServiceRole.entities.UsageLog.create({
        business_id,
        date: today,
        pillar: pillar + '_review',
        feature: pillar,
        subfeature: 'review',
        model: 'claude-haiku-4-5',
        input_tokens: tokensIn2,
        output_tokens: tokensOut2,
        cost_eur: cost2,
        is_demo: false,
      }),
    ]);

    // Increment trial cost if trialing
    if (business.subscription_status === 'trialing' && totalCost > 0) {
      await base44.asServiceRole.entities.Business.update(business_id, {
        trial_cost_used_eur: (business.trial_cost_used_eur || 0) + totalCost,
      });
    }

    // Samodejno odobreni osnutki (draft_mode = false): workflow "Send Email on Draft Approved" se sproži samo ob UPDATE,
    // zato pošiljanje sprožimo neposredno (interni klic, ne blokira odgovora).
    if (draftStatus === 'approved') {
      base44.asServiceRole.functions.invoke('sendApprovedDraft', { draft_id: draft.id, internal_secret: INTERNAL_SECRET }).catch(() => {});
    }

    return Response.json({ success: true, draft, quality_score: qualityScore, approved: reviewData.approved, issues: reviewData.issues_found });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});