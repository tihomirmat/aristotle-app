import React, { useState, useEffect } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { useBusiness } from "@/lib/business-context";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Save, Loader2, CreditCard, Mail, Calendar, User, FlaskConical, Trash2, RotateCcw, Mic, Info, FileText, Copy, Check } from "lucide-react";
import BillingTab from "@/components/nastavitve/BillingTab";
import { seedDemoData } from "@/functions/seedDemoData";
import { clearDemoData } from "@/functions/clearDemoData";
import { testSmtp } from "@/functions/testSmtp";
import { fnError } from "@/lib/fn-error";
import GlasZnamkeTab from "@/components/nastavitve/GlasZnamkeTab";
import TerminiTab from "@/components/nastavitve/TerminiTab";
import MailboxCard from "@/components/nastavitve/MailboxCard";
import ConnectionsOverview, { CampaignMailboxesCard, InvoiceAddressCard } from "@/components/nastavitve/ConnectionsOverview";
import AutoSendCard from "@/components/nastavitve/AutoSendCard";
import FeaturesCard from "@/components/nastavitve/FeaturesCard";
import SourcesTab from "@/components/nastavitve/SourcesTab";
import DataTab from "@/components/nastavitve/DataTab";
import { Database } from "lucide-react";
import { Users as UsersIcon } from "lucide-react";
import ServicesPicker from "@/components/ServicesPicker";
import IndustryPicker from "@/components/IndustryPicker";
import OffersPicker from "@/components/OffersPicker";
import { LEGACY_LABEL } from "@/lib/industries";
import { LayoutGrid } from "lucide-react";
import { toast as sonnerToast } from "sonner";
import { useToast } from "@/components/ui/use-toast";
import { useSearchParams, useNavigate } from "react-router-dom";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";

const INDUSTRY_LABELS = { gym: "Fitnes / Gym", dental_medspa: "Zobozdravstvo / Med Spa", home_services: "Domače storitve", restaurant: "Restavracija / Café", salon_barber: "Salon / Frizerstvo", auto: "Avto storitve", other: "Drugo" };

export default function Nastavitve() {
  const { business, user } = useBusiness();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const defaultTab = searchParams.get("tab") || "profil";

  const [form, setForm] = useState({
    name: "", industry_template: "other", phone: "", address: "", website: "",
    hours: "", services: "", main_services: "", industry: "", current_offer: "", google_review_link: "",
  });
  const [savedForm, setSavedForm] = useState(null);
  const [formErrors, setFormErrors] = useState({});
  const [bookingForm, setBookingForm] = useState({
    booking_enabled: false, booking_auto_mode: false,
    booking_hours_start: "09:00", booking_hours_end: "17:00",
    booking_buffer_minutes: 15, booking_default_duration_minutes: 60,
    booking_max_advance_days: 30, booking_min_advance_hours: 4,
    booking_proposals_count: 3, booking_response_window_hours: 24,
  });

  useEffect(() => {
    if (business) {
      const initial = {
        name: business.name || "",
        industry_template: business.industry_template || "other",
        phone: business.phone || "",
        address: business.address || "",
        website: business.website || "",
        hours: business.hours || "",
        services: business.services && !business.services.includes("\n") && business.services.includes(",") ? business.services.split(/,(?![^()]*\))/).map((s) => s.trim()).filter(Boolean).join("\n") : (business.services || ""),
        main_services: business.main_services || "",
        industry: business.industry || LEGACY_LABEL[business.industry_template] || "",
        current_offer: business.current_offer || "",
        google_review_link: business.google_review_link || "",
      };
      setForm(initial);
      setSavedForm(initial);
      setBookingForm({
        booking_enabled: business.booking_enabled || false,
        booking_auto_mode: business.booking_auto_mode || false,
        booking_hours_start: business.booking_hours_start || "09:00",
        booking_hours_end: business.booking_hours_end || "17:00",
        booking_buffer_minutes: business.booking_buffer_minutes || 15,
        booking_default_duration_minutes: business.booking_default_duration_minutes || 60,
        booking_max_advance_days: business.booking_max_advance_days || 30,
        booking_min_advance_hours: business.booking_min_advance_hours || 4,
        booking_proposals_count: business.booking_proposals_count || 3,
        booking_response_window_hours: business.booking_response_window_hours || 24,
      });
    }
  }, [business]);

  // Toast po OAuth callbacku Google Koledarja (?gcal=connected|error)
  useEffect(() => {
    const gcal = searchParams.get("gcal");
    if (gcal === "connected") {
      sonnerToast.success("Google Koledar je povezan.");
      navigate("/nastavitve?tab=termini", { replace: true });
    } else if (gcal === "error") {
      sonnerToast.error("Povezovanje Google Koledarja ni uspelo. Poskusite znova.");
      navigate("/nastavitve?tab=termini", { replace: true });
    }
  }, [searchParams]);

  const PHONE_RE = /^(\+386[\s]?|0)[1-9][\s]?[0-9]{2}[\s]?[0-9]{3}[\s]?[0-9]{3}$/;
  const URL_RE = /^https?:\/\/.+/;

  const isDirty = savedForm && JSON.stringify(form) !== JSON.stringify(savedForm);

  const validateProfile = () => {
    const errors = {};
    if (form.phone && !PHONE_RE.test(form.phone.replace(/\s/g, ""))) errors.phone = "Neveljavna telefonska številka (npr. +38640123456)";
    if (form.website && !URL_RE.test(form.website)) errors.website = "Vnesite veljaven URL (npr. https://www.primer.si)";
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const saveMutation = useMutation({
    mutationFn: async (data) => {
      if (business?.id) {
        return base44.entities.Business.update(business.id, data);
      } else {
        return base44.entities.Business.create({ ...data, onboarding_complete: true });
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["business"] });
      setSavedForm({ ...form });
      setFormErrors({});
      sonnerToast.success("Profil je posodobljen.");
    },
    onError: (err) => {
      sonnerToast.error("Napaka pri shranjevanju: " + (err?.message || "Neznana napaka"));
    },
  });

  const isTrialing = business?.subscription_status === "trialing";
  const isHealthOk = business?.email_last_health_check_status === "ok";
  const [demoLoading, setDemoLoading] = useState(null); // 'seed' | 'clear' | null
  const [smtpTesting, setSmtpTesting] = useState(false);
  const [smtpResult, setSmtpResult] = useState(null);
  const target = String(business?.smtp_user || "").toLowerCase().trim();
  const currentTest = smtpResult?.bid === business?.id && smtpResult?.to === target ? smtpResult : null;
  const handleTestSmtp = async (checkId = "") => {
    if (!business?.id || !target || smtpTesting) return;
    setSmtpTesting(true);
    const show = (message, id = "", received = false) => setSmtpResult({ bid: business.id, to: target, message, id, received });
    let id = checkId;
    try {
      if (!id) {
        const res = await testSmtp({ action: "send", business_id: business.id, to_email: target });
        const data = res?.data ?? res;
        if (!data?.success || data.sent_to !== target) { show(data?.error || "Pošiljanje ni potrjeno. Preverite predal."); return; }
        id = data.can_check ? data.test_id : "";
        show("Strežnik SMTP je sprejel sporočilo za " + target + ".", id);
        if (!id) return;
        await new Promise(resolve => setTimeout(resolve, 2200));
      }
      const result = await testSmtp({ action: "check", business_id: business.id, test_id: id });
      const reply = result?.data ?? result;
      if (reply?.received) show("Prejem potrjen v predalu " + target + ". SMTP in IMAP delujeta.", id, true);
      else show(reply?.error || "SMTP je sprejel sporočilo. V mapi Prejeto ga še ni. Prejem lahko preverite brez novega pošiljanja.", id);
    } catch (err) {
      show(id ? "Prejem še ni potrjen. Poskusite ponovno preveriti prejem." : fnError(err) || "Pošiljanje ni potrjeno. Preverite predal.", id);
    } finally {
      setSmtpTesting(false);
    }
  };
  const [copiedToken, setCopiedToken] = useState(false);

  const invoiceAddress = business?.invoice_inbound_token
    ? `inv-${business.invoice_inbound_token}@mail.base44.app`
    : null;

  const handleCopyInvoiceAddress = () => {
    if (invoiceAddress) {
      navigator.clipboard.writeText(invoiceAddress);
      setCopiedToken(true);
      setTimeout(() => setCopiedToken(false), 2000);
    }
  };

  const generateToken = () => {
    const token = Math.random().toString(36).substring(2, 10) + Math.random().toString(36).substring(2, 10);
    saveMutation.mutate({ invoice_inbound_token: token });
  };

  const DEMO_LEADS = [
    { name: "Ana Novak", email: "ana.novak@example.si", phone: "+386 40 111 222", status: "new", source: "form" },
    { name: "Marko Horvat", email: "marko.horvat@example.si", phone: "+386 41 333 444", status: "contacted", source: "chatbot" },
    { name: "Petra Kovač", email: "petra.kovac@example.si", phone: "+386 31 555 666", status: "replied", source: "manual", tags: ["VIP"] },
    { name: "Jure Krajnc", email: "jure.krajnc@example.si", phone: "+386 51 777 888", status: "new", source: "import" },
    { name: "Maja Vidmar", email: "maja.vidmar@example.si", phone: "+386 40 999 111", status: "converted", source: "form" },
    { name: "Tomaž Zupančič", email: "tomaz.zupancic@example.si", phone: "+386 41 222 333", status: "contacted", source: "chatbot", tags: ["VIP"] },
    { name: "Nina Rupnik", email: "nina.rupnik@example.si", phone: "+386 31 444 555", status: "new", source: "manual" },
    { name: "Andrej Pavlič", email: "andrej.pavlic@example.si", phone: "+386 51 666 777", status: "unsubscribed", source: "form" },
    { name: "Sara Bezjak", email: "sara.bezjak@example.si", phone: "+386 40 888 999", status: "replied", source: "chatbot" },
    { name: "Luka Hribar", email: "luka.hribar@example.si", phone: "+386 41 111 333", status: "converted", source: "manual" },
  ];

  const handleSeedDemo = async () => {
    setDemoLoading('seed');
    try {
      const res = await seedDemoData({ business_id: business.id });
      if (res?.data?.error) throw new Error(res.data.error);
      sonnerToast.success("Demo podatki ustvarjeni z AI osnutki in bazo znanja");
      queryClient.invalidateQueries();
    } catch (e) {
      sonnerToast.error("Napaka pri polnjenju demo podatkov: " + fnError(e));
    } finally {
      setDemoLoading(null);
    }
  };

  // Brisanje demo podatkov gre prek backend funkcije, ki briše SAMO zapise tega podjetja
  // (prej: filter({ is_demo: true }) brez business_id → admin bi zbrisal demo podatke vseh podjetij).
  const handleClearDemo = async () => {
    setDemoLoading('clear');
    try {
      const res = await clearDemoData({ business_id: business.id });
      if (res?.data?.error) throw new Error(res.data.error);
      sonnerToast.success(`Demo podatki počiščeni (${res?.data?.deleted ?? 0} zapisov)`);
      queryClient.invalidateQueries();
    } catch (e) {
      sonnerToast.error("Napaka pri brisanju: " + fnError(e));
    } finally {
      setDemoLoading(null);
    }
  };

  return (
    <div>
      <div className="mb-6">
        <h1>Nastavitve</h1>
      </div>

      {/* Levo (1/4): seznam nastavitev z opisi; desno (3/4): izbrana nastavitev */}
      <Tabs defaultValue={defaultTab} orientation="vertical" className="grid lg:grid-cols-[minmax(220px,1fr)_minmax(0,3fr)] gap-6 items-start">
        <TabsList className="h-auto w-full flex flex-col items-stretch gap-0.5 bg-card border rounded-xl p-2 lg:sticky lg:top-20">
          {[
            ["profil", User, "Profil", "Podatki podjetja in storitve"],
            ["glas", Mic, "Glas znamke", "Kako AI piše, podpis, naučena pravila"],
            ["pomocniki", LayoutGrid, "Pomočniki", "Kateri pomočniki so vklopljeni"],
            ["viri", UsersIcon, "Viri strank", "Obrazec na strani, uvoz strank"],
            ["integracije", Mail, "Povezave", "E-poštni predal, naslovi, koledar"],
            ["termini", Calendar, "Termini", "Google Koledar in prosti termini"],
            ["billing", CreditCard, "Naročnina", "Paket in plačila"],
            ["podatki", Database, "Vaši podatki", "Prenos in mesečna kopija"],
            ...(user?.role === "admin" ? [["racuni", FileText, "Računi (admin)", "Naslov za posredovanje, webhook"]] : []),
          ].map(([v, Icon, label, hint]) => (
            <TabsTrigger key={v} value={v}
              className="w-full justify-start items-start gap-3 rounded-lg px-3 py-2.5 text-left whitespace-normal text-muted-foreground hover:bg-muted/60 hover:text-foreground data-[state=active]:bg-accent data-[state=active]:text-accent-foreground data-[state=active]:shadow-none">
              <Icon className="w-4 h-4 mt-0.5 shrink-0" />
              <span className="min-w-0"><span className="block text-sm font-medium">{label}</span><span className="block text-xs font-normal text-muted-foreground">{hint}</span></span>
            </TabsTrigger>
          ))}
        </TabsList>

        <div className="min-w-0 [&>[role=tabpanel]]:mt-0">

        {/* PROFIL */}
        <TabsContent value="profil">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4 pb-24 items-start">
            <div className="space-y-2"><Label>Ime podjetja *</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div className="space-y-2">
              <Label>Dejavnost</Label>
              <IndustryPicker value={form.industry} onChange={({ industry, industry_template }) => setForm({ ...form, industry, industry_template })} />
            </div>
            <div className="space-y-2">
              <Label>Telefon</Label>
              <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+386 40 123 456" className={formErrors.phone ? "border-destructive" : ""} />
              {formErrors.phone && <p className="text-xs text-destructive">{formErrors.phone}</p>}
            </div>
            <div className="space-y-2"><Label>Naslov</Label><Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="Ulica 1, Ljubljana" /></div>
            <div className="space-y-2">
              <Label>Spletna stran</Label>
              <Input value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} placeholder="https://www.primer.si" className={formErrors.website ? "border-destructive" : ""} />
              {formErrors.website && <p className="text-xs text-destructive">{formErrors.website}</p>}
            </div>
            <div className="space-y-2"><Label>Delovni čas</Label><Input value={form.hours} onChange={(e) => setForm({ ...form, hours: e.target.value })} placeholder="Pon–Pet 8:00–18:00" /></div>
            <div className="space-y-2 md:col-span-2"><Label>Storitve</Label><ServicesPicker value={form.services} main={form.main_services} onChange={({ services, main_services }) => setForm({ ...form, services, main_services })} /></div>
            <div className="space-y-2 md:col-span-2"><Label>Akcije in posebne ponudbe <span className="text-muted-foreground font-normal">(označene veljajo)</span></Label><OffersPicker options={[]} value={form.current_offer} onChange={(v) => setForm({ ...form, current_offer: v })} /></div>
            <div className="space-y-2"><Label>Povezava za Google ocene</Label><Input value={form.google_review_link} onChange={(e) => setForm({ ...form, google_review_link: e.target.value })} placeholder="https://g.page/r/..." /></div>

            {/* STICKY SAVE BAR */}
            {isDirty && (
              <div className="fixed bottom-0 left-0 right-0 z-50 border-t border-border bg-background/95 backdrop-blur-sm px-6 py-3 flex items-center justify-between gap-4">
                <span className="text-sm text-muted-foreground">Imate neshranjene spremembe</span>
                <div className="flex gap-2">
                  <Button variant="outline" disabled={saveMutation.isPending} onClick={() => { setForm({ ...savedForm }); setFormErrors({}); }}>
                    <RotateCcw className="w-4 h-4 mr-2" /> Razveljavi
                  </Button>
                  <Button disabled={saveMutation.isPending} onClick={() => { if (validateProfile()) saveMutation.mutate(form); }}>
                    {saveMutation.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
                    Shrani spremembe
                  </Button>
                </div>
              </div>
            )}

            {/* DEMO PODATKI — samo admin (porabi AI kredite, ustvari izmišljene stranke) */}
            {user?.role === "admin" && (
            <div className="border rounded-xl p-5 bg-card shadow-sm mt-6 md:col-span-2">
              <h3 className="font-semibold mb-1">Demo podatki</h3>
              <p className="text-sm text-muted-foreground mb-4">
                Napolnite aplikacijo z primernimi demo podatki za predstavitev ali testiranje. Vse demo zapise lahko kasneje s pritiskom enega gumba popolnoma zbrišete.
              </p>
              <div className="flex flex-wrap gap-3">
                <Button onClick={handleSeedDemo} disabled={!!demoLoading} className="gap-2">
                  {demoLoading === 'seed' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FlaskConical className="w-4 h-4" />}
                  Napolni demo podatke
                </Button>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button disabled={!!demoLoading} variant="destructive" className="gap-2">
                      {demoLoading === 'clear' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                      Počisti demo podatke
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Ali ste prepričani?</AlertDialogTitle>
                      <AlertDialogDescription>
                        To bo zbrisalo vse demo zapise v aplikaciji.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Prekliči</AlertDialogCancel>
                      <AlertDialogAction onClick={handleClearDemo} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                        Da, zbriši
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            </div>
            )}
          </div>
        </TabsContent>

        {/* GLAS ZNAMKE */}
        <TabsContent value="viri">
          {business && <SourcesTab business={business} />}
        </TabsContent>

        <TabsContent value="pomocniki">
          {business && <FeaturesCard business={business} />}
        </TabsContent>

        <TabsContent value="glas">
          <GlasZnamkeTab business={business} />
        </TabsContent>

        {/* INTEGRACIJE */}
        <TabsContent value="integracije">
          {searchParams.get("uvod") === "1" && !business?.imap_enabled && (
            <div className="mb-5 rounded-2xl border border-primary/40 bg-accent/60 px-5 py-4 flex items-center gap-4 flex-wrap">
              <div className="flex-1 min-w-[260px]"><p className="font-semibold">Dobrodošli. Še zadnji korak: povežite e-poštni predal.</p><p className="text-sm text-muted-foreground mt-0.5">Vpišite e-naslov podjetja in geslo v kartico »Vaš e-poštni predal« spodaj. AI bo potem sam našel povpraševanja v vaši pošti.</p></div>
              <Button variant="outline" onClick={() => navigate("/")}>Pozneje, pojdi na pregled</Button>
            </div>
          )}
          <div className="mb-5"><ConnectionsOverview business={business} /></div>
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-start">
            <div className="space-y-5">
            <div id="predal" className="scroll-mt-24"><MailboxCard business={business} /></div>
            {business?.email_provider === "smtp" && target && !business?.is_demo && (
              <div className="card-elevated p-5 space-y-3">
                <h3 className="font-semibold">Preizkus pošte</h3>
                <p className="text-sm text-muted-foreground">Eno sporočilo s tega predala pošljemo samo na <strong>{target}</strong>.</p>
                {currentTest && <p role="status" className={currentTest.received ? "text-sm text-emerald-700" : "text-sm"}>{currentTest.message}</p>}
                {!currentTest?.received && <button className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50" type="button" disabled={smtpTesting} onClick={() => handleTestSmtp(currentTest?.id || "")}>
                  {smtpTesting ? "Preverjam …" : currentTest?.id ? "Preveri prejem brez pošiljanja" : "Pošlji preizkus na svoj naslov"}
                </button>}
              </div>
            )}
            <InvoiceAddressCard business={business} />

            <div className="card-elevated p-6 flex items-center gap-4">
              <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[hsl(229,88%,31%)] to-[hsl(258,92%,40%)] flex items-center justify-center shrink-0">
                <Calendar className="w-5 h-5 text-white" />
              </div>
              <div className="flex-1">
                <h3 className="text-lg">Google Koledar</h3>
                <p className="text-sm text-muted-foreground mt-0.5">{business?.google_calendar_connected ? `Povezan: ${business?.google_calendar_email || "Google račun"}. Asistent vidi vaše proste termine.` : "Asistent bo strankam predlagal proste termine iz vašega koledarja."}</p>
              </div>
              <Button variant={business?.google_calendar_connected ? "outline" : "default"} className={business?.google_calendar_connected ? "" : "btn-brand"} onClick={() => navigate("/nastavitve?tab=termini")}>
                {business?.google_calendar_connected ? "Nastavitve terminov" : "Poveži koledar"}
              </Button>
            </div>

            </div>
            <div className="space-y-5">
            <CampaignMailboxesCard business={business} />
            <AutoSendCard business={business} isTrialing={isTrialing} />

            {/* AI model — samo skrbnik */}
            {user?.role === "admin" && (
            <div className="bg-card border rounded-xl p-5 shadow-sm space-y-4">
              <h3 className="font-semibold">AI model (skrbnik)</h3>
              <div className="space-y-2">
                <Label>AI model</Label>
                <Select
                  value={business?.anthropic_model || "haiku"}
                  disabled={isTrialing}
                  onValueChange={(v) => saveMutation.mutate({ anthropic_model: v })}
                >
                  <SelectTrigger className={isTrialing ? "opacity-50 cursor-not-allowed" : ""}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="haiku">Haiku (hitrost)</SelectItem>
                    <SelectItem value="sonnet">Sonnet (ravnovesje)</SelectItem>
                    <SelectItem value="opus">Opus (kakovost)</SelectItem>
                  </SelectContent>
                </Select>
                {isTrialing && (
                  <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                    <Info className="w-3.5 h-3.5 shrink-0" />
                    Med preizkusom se vedno uporablja model Haiku.
                  </p>
                )}
              </div>
            </div>
            )}
            </div>
          </div>
        </TabsContent>

        {/* TERMINI */}
        <TabsContent value="termini">
          <TerminiTab business={business} />
        </TabsContent>

        {/* VAŠI PODATKI */}
        <TabsContent value="podatki">
          <DataTab business={business} />
        </TabsContent>

        {/* BILLING */}
        <TabsContent value="billing">
          <BillingTab business={business} />
        </TabsContent>

        {/* RAČUNI */}
        <TabsContent value="racuni">
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-start">
            {/* Enable toggle */}
            <div className="bg-card border rounded-xl p-5 shadow-sm space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="font-semibold">Mesečni paket računov za računovodjo</h3>
                  <p className="text-sm text-muted-foreground mt-0.5">
                    Sistem vsak 1. v mesecu samodejno zbere vse prejete račune in jih pošlje na e-naslov računovodje.
                  </p>
                </div>
                <Switch
                  checked={business?.invoice_enabled ?? false}
                  onCheckedChange={(v) => saveMutation.mutate({ invoice_enabled: v })}
                />
              </div>

              {business?.invoice_enabled && (
                <div className="space-y-3 pt-3 border-t">
                  <div className="space-y-2">
                    <Label>E-naslov računovodje</Label>
                    <Input
                      type="email"
                      placeholder="racunovodja@primer.si"
                      defaultValue={business?.accountant_email || ""}
                      onBlur={(e) => saveMutation.mutate({ accountant_email: e.target.value })}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Inbound address + webhook setup */}
            <div className="bg-card border rounded-xl p-5 shadow-sm space-y-4">
              <h3 className="font-semibold flex items-center gap-2"><Mail className="w-4 h-4 text-primary" /> Avtomatski zajem računov (e-pošta)</h3>
              <p className="text-sm text-muted-foreground">
                Prejete račune posredujte (ali jih dajte v CC) na spodnji naslov, sistem pa bo samodejno zajel PDF/slike iz prilog. Račune lahko vedno dodate tudi ročno na strani Računi.
              </p>

              {invoiceAddress ? (
                <div className="space-y-3">
                  <div>
                    <p className="text-xs font-medium text-muted-foreground mb-1">Vaš naslov za prejemanje (CC dobaviteljem):</p>
                    <div className="flex items-center gap-2 bg-muted/60 rounded-lg px-3 py-2 text-xs font-mono">
                      <span className="flex-1 break-all">{invoiceAddress}</span>
                      <Button size="sm" variant="ghost" className="h-6 px-2 shrink-0" onClick={handleCopyInvoiceAddress}>
                        {copiedToken ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      </Button>
                    </div>
                  </div>
                  {user?.role === "admin" && (<>
                  <div>
                    <p className="text-xs font-medium text-muted-foreground mb-1">Webhook URL (usmerite Mailgun Route ali Resend inbound sem):</p>
                    <div className="flex items-center gap-2 bg-muted/60 rounded-lg px-3 py-2 text-xs font-mono break-all">
                      <span className="flex-1">https://aristotle-smart-growth.base44.app/api/functions/inboundInvoiceEmail</span>
                    </div>
                  </div>
                  <div className="bg-muted/40 rounded-lg p-3 text-xs text-muted-foreground space-y-1">
                    <p className="font-medium text-foreground">Navodila za Mailgun:</p>
                    <p>1. V Mailgun odprite <em>Receiving → Routes → Create Route</em></p>
                    <p>2. Filter: <code className="bg-muted px-1 rounded">match_recipient("{invoiceAddress}")</code></p>
                    <p>3. Action: <code className="bg-muted px-1 rounded">forward("webhook URL zgoraj")</code> + <code className="bg-muted px-1 rounded">store()</code></p>
                    <p className="font-medium text-foreground mt-2">Navodila za Resend:</p>
                    <p>1. V Resend odprite <em>Inbound → Add endpoint</em> in vnesite webhook URL</p>
                    <p>2. Nastavite svojo domeno, da pošilja e-pošto do <code className="bg-muted px-1 rounded">{invoiceAddress}</code></p>
                  </div>
                  </>)}
                </div>
              ) : (
                <Button variant="outline" size="sm" onClick={generateToken} disabled={saveMutation.isPending}>
                  {saveMutation.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                  Ustvari naslov za prejemanje
                </Button>
              )}
            </div>
          </div>
        </TabsContent>
        </div>
      </Tabs>
    </div>
  );
}