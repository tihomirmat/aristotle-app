import React from "react";
import BiroSetup from "@/components/BiroSetup";
import { validReviewLink } from "../../base44/shared/reviewRules.js";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { useBusiness } from "@/lib/business-context";
import { hasModule } from "@/lib/entitlements";
import { featureOn } from "@/lib/features";
import { cnt, W } from "@/lib/crm";

import { Inbox, MessageSquare, Star, FileSignature, FileText, ArrowRight, Plus, Check } from "lucide-react";
import { TONES, StatusPill } from "@/components/pomocniki/HelperKit";

// Vsi pomočniki na eni strani: kateri deluje, kaj čaka na vas, en gumb za naslednji korak.
function HelperCard({ icon: Icon, tone, title, desc, ok, statusLabel, now, attention = false, steps = [], cta, to, wide = false, first }) {
  const done = steps.filter(Boolean).length;
  return (
    <Link to={to} className={`card-elevated card-hover p-6 flex flex-col group relative ${wide ? "xl:col-span-2" : ""} ${first ? "ring-2 ring-primary/60" : ""}`}>
      {first && <span className="absolute -top-3 left-6 rounded-full bg-primary text-white text-xs font-bold px-3 py-1 shadow">Začnite tukaj</span>}
      <div className="flex items-start gap-4">
        <div className={`w-14 h-14 rounded-2xl flex items-center justify-center shrink-0 ${TONES[tone]}`}><Icon className="w-7 h-7" /></div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-3 flex-wrap"><h2 className="!text-xl">{title}</h2><StatusPill ok={ok}>{statusLabel}</StatusPill></div>
          <p className="text-muted-foreground mt-1">{desc}</p>
        </div>
      </div>
      <div className="flex items-end gap-4 mt-5 flex-wrap flex-1">
        <div className="flex-1 min-w-[220px]">
          {!ok && steps.length > 0 && (
            <div className="flex items-center gap-2 mb-2">
              {steps.map((s, i) => <span key={i} className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold ${s ? "bg-emerald-500 text-white" : "bg-muted text-muted-foreground"}`}>{s ? <Check className="w-3.5 h-3.5" strokeWidth={3} /> : i + 1}</span>)}
              <span className="text-xs text-muted-foreground">Narejeno {done} od {steps.length}</span>
            </div>
          )}
          <p className={`text-sm font-medium ${attention ? "text-primary" : "text-foreground/80"}`}>{now}</p>
        </div>
        <span className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition-colors ${attention || first ? "btn-brand" : "border bg-card group-hover:border-foreground/30"}`}>{cta}<ArrowRight className="w-4 h-4" /></span>
      </div>
    </Link>
  );
}

export default function Pomocniki() {
  const { business } = useBusiness();
  const bid = business?.id;
  const on = (k) => featureOn(business, k);
  /** @template T @param {string} key @param {()=>Promise<T[]>} fn @param {boolean} [enabled] */
  const q = (key, fn, enabled = true) => ({ queryKey: [key, bid], queryFn: fn, enabled: !!bid && enabled });
  const { data: docs = [] } = useQuery(q("kb", () => base44.entities.KnowledgeBase.filter({ business_id: bid }), on("chat")));
  const { data: convs = [] } = useQuery(q("convs", () => base44.entities.ChatbotConversation.filter({ business_id: bid }, "-started_at", 100), on("chat")));
  const { data: drafts = [] } = useQuery(q("ocene-drafts", () => base44.entities.DraftMessage.filter({ business_id: bid })));
  const { data: templates = [] } = useQuery(q("offer-templates", () => base44.entities.OfferTemplate.filter({ business_id: bid }), on("offers")));
  const { data: offers = [] } = useQuery(q("offer-generations", () => base44.entities.OfferGeneration.filter({ business_id: bid }, "-created_date", 50), on("offers")));
  const { data: invoices = [] } = useQuery(q("invoices", () => base44.entities.Invoice.filter({ business_id: bid }), on("invoices")));
  const { data: senders = [] } = useQuery(q("biro-mailboxes", () => base44.entities.SendingMailbox.filter({business_id:bid}, "-created_date", 100, 0, ["id","status","is_demo"]), on("campaigns") && hasModule(business,"pillar_reactivation")));

  const waitingReplies = drafts.filter((d) => ["pending", "flagged_for_review"].includes(d.status) && d.pillar !== "review_request" && !d.is_demo).length;
  const mailOn = !!(business?.imap_enabled && business?.email_provider === "smtp" && business?.smtp_host && business?.smtp_user);
  const real = convs.filter((c) => c.visitor_id !== "lastnik_preizkus");
  const chatWaiting = real.filter((c) => c.escalated && c.status !== "resolved").length;
  const learned = docs.length > 0; const installed = !!business?.chat_installed_url || real.length > 0;
  const reviewSent = drafts.filter((d) => d.pillar === "review_request" && d.status === "sent" && !d.is_demo).length;
  const hasLink = validReviewLink(business?.google_review_link);
  const calendar = !!business?.google_calendar_connected;
  const digest = !!business?.daily_digest_enabled;
  const autoReview = !!business?.review_requests_enabled;
  const goodOffers = offers.filter((o) => o.status !== "failed" && (o.output_markdown || o.output_pdf_url));
  const invWaiting = invoices.filter((i) => i.status === "captured").length;
  const accOn = !!(business?.invoice_enabled && business?.accountant_email);

  const cards = [
    { show: true, wide: true, icon: Inbox, tone: "blue", title: "Odgovori na povpraševanja", desc: "V vaši pošti najde povpraševanja in pripravi odgovor. Vi ga preberete in pošljete.",
      ok: mailOn, statusLabel: mailOn ? "Deluje" : "Povežite e-pošto", steps: [mailOn], attention: waitingReplies > 0,
      now: !mailOn ? "Povežite svoj e-poštni predal — samo e-naslov in geslo." : waitingReplies ? `Na vašo potrditev čaka: ${cnt(waitingReplies, ["odgovor", "odgovora", "odgovori", "odgovorov"])}.` : `Bere predal ${business?.imap_user || ""}. Trenutno nič ne čaka.`,
      cta: !mailOn ? "Poveži e-pošto" : waitingReplies ? "Preglej odgovore" : "Odpri stranke", to: !mailOn ? "/nastavitve?tab=integracije" : "/stranke?tab=odgovori" },
    { show: on("chat") && hasModule(business, "pillar_chatbot"), icon: MessageSquare, tone: "orange", title: "Spletni klepet", desc: "Na vaši spletni strani odgovarja obiskovalcem, tudi ponoči.",
      ok: learned && installed, statusLabel: learned && installed ? "Pogovori evidentirani" : "Nastavite v 5 minutah", steps: [learned, installed], attention: chatWaiting > 0,
      now: !learned ? "Najprej naj prebere vašo spletno stran." : !installed ? "Preizkusite ga in ga dajte na svojo stran." : chatWaiting ? `Na vas čaka: ${cnt(chatWaiting, W.pogovor)}.` : real.length ? `Doslej: ${cnt(real.length, W.pogovor)}.` : "Čaka na prvega obiskovalca.",
      cta: learned && installed ? "Odpri pogovore" : learned ? "Nadaljuj nastavitev" : "Nastavi klepet", to: "/klepet" },
    { show: on("reviews") && hasModule(business, "pillar_reviews"), icon: Star, tone: "amber", title: "Google ocene", desc: "Po opravljenem delu stranko vljudno prosi za oceno.",
      ok: hasLink, statusLabel: hasLink ? autoReview ? "Osnutek po " + (business?.review_request_delay_hours || 24) + " h" : "Ročna priprava" : "Dodajte povezavo", steps: [hasLink],
      now: !hasLink ? "Prilepite povezavo do svojih Google ocen." : `Poslane prošnje: ${reviewSent}.`, cta: hasLink ? "Odpri ocene" : "Nastavi ocene", to: "/ocene" },
    { show: on("offers") && hasModule(business, "pillar_offers"), icon: FileSignature, tone: "violet", title: "Ponudbe", desc: "Ponudbo pripravi po vašem vzorcu v nekaj minutah.",
      ok: templates.length > 0 || goodOffers.length > 0, statusLabel: templates.length > 0 || goodOffers.length > 0 ? "Pripravljeno" : "Dodajte prvo ponudbo", steps: [templates.length > 0, goodOffers.length > 0],
      now: !templates.length && !goodOffers.length ? "Dodajte ponudbo, ki jo že pošiljate — postane vaš vzorec." : `Pripravljene ponudbe: ${goodOffers.length}.`, cta: templates.length ? "Odpri ponudbe" : "Dodaj ponudbo", to: "/ponudbe" },
    { show: on("invoices"), icon: FileText, tone: "green", title: "Računi za računovodjo", desc: "Prejete račune zbere in jih enkrat na mesec pošlje računovodji.",
      ok: accOn, statusLabel: accOn ? "Deluje" : "Vpišite računovodjo", steps: [mailOn || invoices.length > 0, accOn],
      now: !accOn ? "Vpišite e-naslov računovodje, da gredo računi k njemu sami." : invWaiting ? `Na pošiljanje čaka: ${cnt(invWaiting, W.racun)}.` : "Trenutno nič ne čaka.", cta: accOn ? "Odpri račune" : "Nastavi račune", to: "/racuni" },
    { show: true, icon: Check, tone:"green", title:"Termini", desc:"V koledarju preglejte termine ali povežite predloge z razpoložljivostjo.",
      ok:calendar, statusLabel:calendar ? "Koledar povezan":"Brez povezave", now:calendar?"Preverite dogovorjene termine.":"Za predloge prostih terminov povežite Google Koledar.", cta:calendar?"Odpri termine":"Poveži koledar", to:calendar?"/termini":"/nastavitve?tab=termini" },
    { show: on("campaigns") && hasModule(business,"pillar_reactivation"), icon:Inbox, tone:"orange", title:"E-poštne kampanje", desc:"Pripravite seznam, predal in zaporedje sporočil.",
      ok:senders.some(m=>m.status==="ok" && !m.is_demo), statusLabel:senders.some(m=>m.status==="ok" && !m.is_demo) ? "Predal povezan":"Preverite predal", now:"Kampanje uporabljajo ločene poštne predale.", cta:"Odpri kampanje", to:"/kampanje" },
    { show: hasModule(business,"pillar_assistant"), icon:MessageSquare, tone:"violet", title:"Poslovni asistent",desc:"Vprašajte za pregled dneva, nalog in strank.",
      ok:true, statusLabel:"Na voljo", now:"Pregled pripravite na zahtevo.", cta:"Vprašaj asistenta",to:"/asistent" },
    { show: hasModule(business,"pillar_digest"), icon:FileText,tone:"blue",title:"Jutranji povzetek",desc:"Dnevni pregled povpraševanj in opravil po e-pošti.",
      ok:digest,statusLabel:digest?"Vključen":"Izključen",now:digest?"Izbrana ura prejema je "+(business?.daily_digest_hour ?? 8)+".00.":"Vklopite povzetek in izberite uro.",cta:"Nastavitve povzetka",to:"/nastavitve?tab=integracije" },
  ].filter((c) => c.show);
  const working = cards.filter((c) => c.ok).length;
  const firstTodo = cards.some((c) => c.attention) ? null : cards.find((c) => !c.ok);
  const hidden = ["chat", "reviews", "campaigns", "offers", "invoices"].some(k => !on(k));

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1>Moduli BIRO 2</h1>
          <p className="text-muted-foreground mt-1">Po trenutnih nastavitvah je pripravljenih {working} od {cards.length} prikazanih modulov.</p>
        </div>
        <Link to="/nastavitve?tab=pomocniki" className="inline-flex items-center gap-2 rounded-xl border bg-card px-4 py-2 text-sm font-medium hover:bg-muted"><Plus className="w-4 h-4" />{hidden ? "Dodaj modul" : "Izberi module"}</Link>
      </div>
      <Link to="/zacetek" className="card-elevated card-hover p-4 flex gap-4 items-center justify-between">
        <div><h2 className="!text-base">Hitri začetek</h2><p className="text-sm mt-1 text-muted-foreground">Preizkusite orodja brez vpisa v CRM ali pošiljanja strankam.</p></div>
        <ArrowRight size={18} />
      </Link>
      <BiroSetup key={bid} initial={business || {}} />
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <a href="https://app.spletnost.si" target="_blank" rel="noopener noreferrer" className="card-elevated card-hover p-4">
          <h2 className="!text-base">DIGI CRM ↗</h2><p className="text-sm mt-1 text-muted-foreground">Odpri ločeno evidenco prodaje. Stiki se ne prenašajo samodejno.</p>
        </a>
        <Link to="/stranke" className="card-elevated card-hover p-4"><h2 className="!text-base">Stranke BIRO 2</h2><p className="text-sm mt-1 text-muted-foreground">Povpraševanja, odgovori in zaključeno delo za Google ocene.</p></Link>
        <Link to="/opravila" className="card-elevated card-hover p-4"><h2 className="!text-base">Opravila</h2><p className="text-sm mt-1 text-muted-foreground">Kaj je treba narediti in do kdaj.</p></Link>
        <Link to="/nastavitve?tab=podatki" className="card-elevated card-hover p-4"><h2 className="!text-base">Vaši podatki</h2><p className="text-sm mt-1 text-muted-foreground">Izvoz in mesečne kopije.</p></Link>
      </section>
      <div className="grid xl:grid-cols-2 gap-4">{cards.map((c) => <HelperCard key={c.title} {...c} first={c.title === firstTodo?.title} />)}</div>
    </div>
  );
}
