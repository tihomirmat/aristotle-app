import React from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import "/src/index.css";
import { BusinessProvider } from "/src/lib/business-context.jsx";
import AppLayout from "/src/components/layout/AppLayout.jsx";
import { Toaster } from "sonner";

const q = new URLSearchParams(location.search);
const path = q.get("p") || "/"; const scen = q.get("s") || "data";
const h = React.createElement;
const bid = "b1"; const now = Date.now(); const iso = (d) => new Date(now + d * 864e5).toISOString();
const user = { id: "u1", email: "janez@mizarstvo-novak.si", full_name: "Janez Novak", role: q.get("admin") ? "admin" : "user" };
const pillars = { pillar_offers: true, pillar_chatbot: true, pillar_leads: true, pillar_reviews: true, pillar_reactivation: true, pillar_assistant: true };
const FULL = { id: bid, name: "Mizarstvo Novak s.p.", website: "www.mizarstvo-novak.si", owner_email: user.email, created_by: user.email, onboarding_complete: true, created_date: iso(-90), ...pillars, subscription_status: "active",
  imap_enabled: true, imap_user: "info@mizarstvo-novak.si", email_provider: "smtp", smtp_host: "mail.mizarstvo-novak.si", accountant_email: "racunovodstvo@bilanca.si", invoice_enabled: true, offers_free_generations_used: 2,
  invoice_senders: "racuni@telekom.si\n@petrol.si", google_review_link: "https://g.page/r/abc/review" };
const EMPTY = { id: bid, name: "Mizarstvo Novak s.p.", website: "www.mizarstvo-novak.si", owner_email: user.email, created_by: user.email, onboarding_complete: true, created_date: iso(-1), ...pillars, subscription_status: "active" };
const names = ["Marko Kos", "Ana Zupan", "Luka Hribar", "Sara Bizjak", "Peter Vidmar", "Maja Kovač"];
const leads = names.map((n, i) => ({ id: "l" + (i + 1), business_id: bid, name: n, email: n.toLowerCase().replace(" ", ".") + "@gmail.com", source: ["email", "form", "chatbot", "import", "manual", "campaign"][i], status: ["new", "contacted", "replied", "booked", "converted", "converted"][i], created_date: iso(-(i + 1) * 20), consent_email: true }));
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Ljubljana" }).format(new Date());
const cst = ["ok", "ok", "ok", "ok", "ok", "invalid", "bounced", "replied", "unsubscribed", "ok", "ok", "risky"];
const D = {
  leads,
  campaigns: [
    { id: "k1", business_id: bid, name: "Vrnitev starih strank", goal: "reactivation", status: "active", auto_send: false, created_date: iso(-5), steps: [{ subject: "Dolgo se nismo slišali", delay_days: 0, body: "x" }, { subject: "Še vedno smo tukaj", delay_days: 5, body: "y" }], audience: {} },
    { id: "k2", business_id: bid, name: "Predstavitev gradbincem", goal: "acquisition", source: "list", list_ids: ["cl1"], mailbox_ids: ["mb1"], status: "active", auto_send: true, created_date: iso(-3), last_run_at: iso(-0.02), steps: [{ subject: "Predlog za {podjetje}", delay_days: 0, body: "Spoštovani,\n\nizdelujemo pohištvo po meri." }, { subject: "Kratek opomnik", delay_days: 4, body: "x" }, { subject: "Zadnje sporočilo", delay_days: 10, body: "y" }] },
    { id: "k3", business_id: bid, name: "Arhitekti — jesen", goal: "acquisition", source: "list", list_ids: ["cl2"], mailbox_ids: ["mb1"], status: "paused", paused_reason: "bounces", auto_send: true, created_date: iso(-2), steps: [{ subject: "Sodelovanje pri projektih", delay_days: 0, body: "x" }], bounce_alert: { at: iso(-0.1), count: 3, sent: 41, rate: 3 / 41, addresses: [{ email: "info@arhitekt-old.si", reason: "Naslov ne obstaja. (550 5.1.1 User unknown)" }, { email: "biro@studio-x.si", reason: "Domena ne obstaja ali ne sprejema pošte." }, { email: "ana@arh-design.si", reason: "Naslov ne obstaja." }] } },
  ],
  enrollments: [
    { id: "e1", business_id: bid, campaign_id: "k1", lead_id: "l1", status: "active", current_step: 1 },
    { id: "e2", business_id: bid, campaign_id: "k2", contact_id: "lc0", email: "kontakt0@gradbenik0.si", status: "active", current_step: 1, mailbox_id: "mb1" },
    { id: "e3", business_id: bid, campaign_id: "k2", contact_id: "lc6", email: "kontakt6@gradbenik6.si", status: "stopped_bounced", current_step: 1, mailbox_id: "mb1" },
    { id: "e4", business_id: bid, campaign_id: "k2", contact_id: "lc7", email: "kontakt7@gradbenik7.si", status: "stopped_replied", current_step: 2, mailbox_id: "mb1" },
    { id: "e5", business_id: bid, campaign_id: "k3", contact_id: "lc9", email: "kontakt9@gradbenik9.si", status: "stopped_bounced", current_step: 1, mailbox_id: "mb1" },
  ],
  "drafts-all": [{ id: "d1", business_id: bid, lead_id: "l3", status: "pending", pillar: "campaign", campaign_id: "k1", subject: "Re: Povpraševanje", body: "x", created_date: iso(-1) }],
  "sending-mailboxes": [{ id: "mb1", business_id: bid, email: "novice@mizarstvo-novak.si", from_name: "Janez iz Mizarstva Novak", status: "ok", sent_date: today, sent_today: 7, total_sent: 46, first_send_at: iso(-3), last_checked_at: iso(-0.01) }, { id: "mb2", business_id: bid, email: "ponudbe@mizarstvo-novak.si", status: "error", last_error: "Prijava za pošiljanje ni uspela. Preverite geslo predala." }],
  "contact-lists": [{ id: "cl1", business_id: bid, name: "Gradbinci Dolenjska", created_date: iso(-4) }, { id: "cl2", business_id: bid, name: "Arhitekti Ljubljana", created_date: iso(-1) }],
  "list-contacts": cst.map((st, i) => ({ id: "lc" + i, business_id: bid, list_id: i < 9 ? "cl1" : "cl2", email: `kontakt${i}@gradbenik${i}.si`, name: i % 2 ? "Borut Kralj" : "", company: `Gradbenik ${i} d.o.o.`, status: st, check_note: st === "invalid" ? "Domena ne obstaja." : st === "risky" ? "Domena nima poštnega strežnika (MX), dostava je negotova." : "", bounce_reason: st === "bounced" ? "Naslov ne obstaja. (550 5.1.1 User unknown)" : "" })),
  invoices: [{ id: "i1", business_id: bid, supplier_name: "Telekom Slovenije d.d.", amount: 42.9, source: "email", source_email_from: "racuni@telekom.si", subject: "E-račun za oktober", file_name: "r.pdf", file_url: "#", status: "captured", received_date: iso(-35) }, { id: "i3", business_id: bid, supplier_name: "Petrol d.d.", amount: 156.4, source: "forward", status: "captured", file_url: "#", received_date: iso(-2) }],
  "invoice-packages": [],
  "drafts-sidebar": [{ id: "d1" }], "tasks-sidebar": [], "leads-new-sidebar": [],
};
const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false, refetchOnWindowFocus: false, refetchOnMount: false, refetchInterval: false } } });
qc.setQueryData(["me"], user);
qc.setQueryData(["business", user.email], [scen === "empty" ? EMPTY : FULL]);
for (const [k, v] of Object.entries(D)) qc.setQueryData([k, bid], scen === "empty" ? [] : v);
window.__qc = qc;

const PAGES = { "/": "Dashboard", "/racuni": "Racuni", "/kampanje": "Kampanje", "/stranke": "Stranke" };
const mods = {};
await Promise.all(Object.entries(PAGES).map(async ([p, n]) => { try { mods[p] = (await import(/* @vite-ignore */ `/src/pages/${n}.jsx`)).default; } catch (e) { console.warn("skip", n, e.message); } }));
class Catch extends React.Component { constructor(p) { super(p); this.state = { e: null }; } static getDerivedStateFromError(e) { return { e }; } render() { return this.state.e ? h("pre", { id: "smoke-error", style: { color: "red", padding: 20, whiteSpace: "pre-wrap" } }, String(this.state.e.stack || this.state.e)) : this.props.children; } }
createRoot(document.getElementById("root")).render(
  h(Catch, null, h(QueryClientProvider, { client: qc }, h(BusinessProvider, null, h(MemoryRouter, { initialEntries: [path] },
    h(Routes, null, h(Route, { element: h(AppLayout) }, ...Object.entries(mods).map(([p, C]) => h(Route, { key: p, path: p, element: h(C) })), h(Route, { path: "*", element: h("div", { id: "smoke-404" }, "Stran ni v preizkusu: " + path) }))), h(Toaster, { position: "top-right" })))))
);
