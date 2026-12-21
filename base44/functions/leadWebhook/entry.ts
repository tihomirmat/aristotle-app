import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

// Public webhook endpoint — no user auth required
// POST /leadWebhook
// Body: { business_id, name, email, phone?, message?, source?, secret? }
// Optional: set LEAD_WEBHOOK_SECRET env var to require ?secret=xxx query param

Deno.serve(async (req) => {
  // CORS headers for embed form
  const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  };

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405, headers: corsHeaders });
  }

  try {
    // Use createClientFromRequest so asServiceRole is auto-configured by Base44 runtime
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));

    const { business_id, name, phone, message, source, secret } = body;
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';

    // Optional secret validation
    const expectedSecret = Deno.env.get("LEAD_WEBHOOK_SECRET");
    if (expectedSecret && secret !== expectedSecret) {
      return Response.json({ error: "Invalid secret" }, { status: 401, headers: corsHeaders });
    }

    if (!business_id) {
      return Response.json({ error: "business_id is required" }, { status: 400, headers: corsHeaders });
    }
    if (typeof name !== 'string' || !name.trim() || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)) {
      return Response.json({ error: "name and email are required" }, { status: 400, headers: corsHeaders });
    }

    // Validate business exists
    const businesses = await base44.asServiceRole.entities.Business.filter({ id: business_id });
    if (!businesses || businesses.length === 0) {
      return Response.json({ error: "Business not found" }, { status: 400, headers: corsHeaders });
    }

    // Check if lead already exists (by email + business)
    const existing = await base44.asServiceRole.entities.Lead.filter({ business_id, email });
    if (existing.length > 0) {
      return Response.json({ success: true, lead_id: existing[0].id, duplicate: true }, { headers: corsHeaders });
    }

    // Create lead — set created_by to business owner so RLS passes
    const businessOwner = businesses[0].owner_email || businesses[0].created_by;
    const lead = await base44.asServiceRole.entities.Lead.create({
      business_id,
      name: name.trim(),
      email,
      phone: phone?.trim() || "",
      notes: message?.trim() || "",
      source: source || "form",
      status: "new",
      consent_email: body.consent_email === true,
      created_by: businessOwner,
      owner_email: businessOwner,
    });

    // Trigger AI draft via generateDraft function (fire and forget).
    // Osnutek nastane samo, če je modul Pridobivanje aktiven (aktiven trial ali pillar_leads).
    // Opomba: workflow "Lead Nurture ob novem leadu iz obrazca" prav tako kliče onNewFormLead → generateDraft;
    // generateDraft za isto stranko/pillar/korak ne ustvari dvojnika (dedupe).
    const biz = businesses[0];
    const trialActive = biz.subscription_status === 'trialing' && biz.trial_ends_at && new Date(biz.trial_ends_at) > new Date();
    if (trialActive || biz.pillar_leads === true) {
      base44.asServiceRole.functions.invoke('generateDraft', {
        business_id,
        lead_id: lead.id,
        pillar: 'web_form_lead',
        sequence_step: 1,
        internal_secret: Deno.env.get('INTERNAL_FUNCTION_SECRET') || '',
      }).catch(() => {});
    }

    return Response.json({ success: true, lead_id: lead.id }, { headers: corsHeaders });
  } catch (error) {
    return Response.json(
      { error: "Internal server error" },
      { status: 500, headers: corsHeaders }
    );
  }
});