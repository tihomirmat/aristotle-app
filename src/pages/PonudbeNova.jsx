import { uploadForProcessing } from "@/lib/private-files";
import React, { useState, useEffect } from "react";
import { useNavigate, useSearchParams, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { useBusiness } from "@/lib/business-context";
import { hasModule } from "@/lib/entitlements";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ChevronRight, ChevronLeft, Loader2, Pencil, CheckCircle, Download, Mail, ThumbsUp, ThumbsDown, AlertCircle, Upload, FileText } from "lucide-react";
import { toast } from "sonner";
import { offerGenerate } from "@/functions/offerGenerate";
import { offerExtract } from "@/functions/offerExtract";
import { offerSend } from "@/functions/offerSend";
import { Label } from "@/components/ui/label";
import OfferPreview from "@/components/ponudbe/OfferPreview";
import DesignOffer from "@/components/ponudbe/DesignOffer";
import OfferCosts from "@/components/ponudbe/OfferCosts";
import { priceText } from "@/lib/offerCosts";

// Backend funkcije vračajo { error, code } s statusom 402/403 — SDK vrže axios napako, sporočilo je v err.response.data
const fnError = (err) => err?.response?.data?.error || err?.data?.error || err?.message || "Neznana napaka";
const fnCode = (err) => err?.response?.data?.code || err?.data?.code || "";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const INPUT_METHODS = [
  { key: "form", label: "Vpišem sam", desc: "Stranko, storitev in ceno vpišete v obrazec." },
  { key: "paste", label: "Prilepim sporočilo stranke", desc: "Prilepite e-pošto ali zapiske, podatke preberemo sami." },
  { key: "ocr", label: "Naložim sliko", desc: "Fotografija ali posnetek zaslona s podatki." },
  { key: "transcript", label: "Naložim posnetek pogovora", desc: "Zvočni ali video posnetek sestanka." },
];

const DEFAULT_GLOBAL_VARS = [
  { key: "podjetje_naziv", label: "Naziv podjetja", type: "text", required: false, placeholder: "Vaše podjetje d.o.o.", default: "" },
  { key: "podjetje_naslov", label: "Naslov podjetja", type: "text", required: false, placeholder: "Ulica 1, Ljubljana", default: "" },
  { key: "podjetje_davcna", label: "Davčna številka", type: "text", required: false, placeholder: "SI12345678", default: "" },
  { key: "podpisnik_ime", label: "Ime podpisnika", type: "text", required: false, placeholder: "Janez Novak", default: "" },
  { key: "stranka_naziv", label: "Naziv stranke", type: "text", required: true, placeholder: "Ime podjetja d.o.o.", default: "" },
  { key: "storitev", label: "Storitev/produkt", type: "textarea", required: true, placeholder: "Opis storitve ali produkta", default: "" },
  { key: "cena", label: "Cena (EUR)", type: "currency", required: false, placeholder: "1.500", default: "" },
  { key: "rok_veljavnosti", label: "Veljavnost ponudbe", type: "date", required: false, placeholder: "", default: "" },
];

export default function PonudbeNova() {
  const { business } = useBusiness();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const templateId = searchParams.get("template");
  const duplicateId = searchParams.get("duplicate");
  const crmLeadId = searchParams.get("lead");
  const crmCompanyId = searchParams.get("company");
  const crmClientName = searchParams.get("client");

  const [step, setStep] = useState(0);
  const [inputMethod, setInputMethod] = useState("form");
  const [formValues, setFormValues] = useState(/** @type {Record<string, string>} */ ({}));
  const [uploadedFile, setUploadedFile] = useState(null);
  const [pasteText, setPasteText] = useState("");
  const [extracting, setExtracting] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [generationResult, setGenerationResult] = useState(null);
  const [generationId, setGenerationId] = useState(null);
  const [showQuotaModal, setShowQuotaModal] = useState(false);
  const [emailDialog, setEmailDialog] = useState(false);
  const [emailForm, setEmailForm] = useState({ to_email: "", subject: "", message: "" });
  const [sendingEmail, setSendingEmail] = useState(false);
  const [rerendering, setRerendering] = useState(false);

  const { data: template } = useQuery({
    queryKey: ["offer-template-single", templateId],
    queryFn: () => base44.entities.OfferTemplate.filter({ id: templateId }).then(d => d[0]),
    enabled: !!templateId,
  });

  const { data: defaultTemplates } = useQuery({
    queryKey: ["offer-templates-default", business?.id],
    queryFn: () => base44.entities.OfferTemplate.filter({ business_id: business.id }),
    enabled: !templateId && !!business?.id,
    // najprej vzorec z vašim dizajnom (najnovejši), nato glavni, nato prvi
    select: (d) => [...d].filter((t) => t.letterhead_url && t.design).sort((x, y) => new Date(y.created_date) - new Date(x.created_date))[0] || d.find((t) => t.is_default) || d[0],
  });

  // Vsi vzorci podjetja — za izbiro vzorca na prvem koraku.
  const { data: allTemplates = [] } = useQuery({
    queryKey: ["offer-templates-all", business?.id],
    queryFn: () => base44.entities.OfferTemplate.filter({ business_id: business.id }),
    enabled: !!business?.id,
  });
  const chooseTemplate = (id) => {
    const next = new URLSearchParams(searchParams);
    next.set("template", id);
    setSearchParams(next, { replace: true });
  };

  // »Spremeni ponudbo«: naložimo obstoječo ponudbo, obrazec se odpre z njenimi podatki.
  const { data: sourceOffer } = useQuery({
    queryKey: ["offer-source", duplicateId],
    queryFn: () => base44.entities.OfferGeneration.filter({ id: duplicateId }).then((d) => d[0] || null),
    enabled: !!duplicateId,
  });
  useEffect(() => {
    if (!sourceOffer) return;
    const vars = { ...(sourceOffer.inputs_json || {}), ...(sourceOffer.resolved_vars_json || {}) };
    if (!vars.stranka_naziv && sourceOffer.client_name) vars.stranka_naziv = sourceOffer.client_name;
    if (!vars.cena && sourceOffer.amount) vars.cena = String(sourceOffer.amount);
    setFormValues((fv) => ({ ...fv, ...vars }));
    if (sourceOffer.template_id && !templateId) chooseTemplate(sourceOffer.template_id);
    setStep(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceOffer?.id]);
  const editing = !!duplicateId;
  const srcLeadId = crmLeadId || sourceOffer?.lead_id || null;
  const srcCompanyId = crmCompanyId || sourceOffer?.company_id || null;

  const activeTemplate = template || defaultTemplates;
  // Stabilna referenca: prej je `business?.offers_global_vars || {}` ob vsakem renderju ustvaril nov objekt →
  // useEffect spodaj se je prožil v neskončni zanki in brisal vnose v obrazcu (vsako novo podjetje).
  const globalVarsJson = JSON.stringify(business?.offers_global_vars || {});
  const globalVars = React.useMemo(() => JSON.parse(globalVarsJson), [globalVarsJson]);

  // Build variables list: global defaults + template vars
  const allVariables = DEFAULT_GLOBAL_VARS.map(v => ({
    ...v,
    default: globalVars[v.key] || v.default || business?.[v.key.replace("podjetje_", "")] || "",
  })).concat((activeTemplate?.variables || []).filter(v => !DEFAULT_GLOBAL_VARS.find(d => d.key === v.key)));

  useEffect(() => {
    // Pre-fill from global vars and business data
    const initial = {};
    DEFAULT_GLOBAL_VARS.forEach(v => {
      initial[v.key] = globalVars[v.key] || "";
    });
    initial.podjetje_naziv = globalVars.podjetje_naziv || business?.name || "";
    initial.podjetje_naslov = globalVars.podjetje_naslov || business?.address || "";
    initial.podpisnik_ime = globalVars.podpisnik_ime || "";
    if (crmClientName) initial.stranka_naziv = crmClientName;
    setFormValues((fv) => ({ ...initial, ...fv, podjetje_naziv: fv.podjetje_naziv || initial.podjetje_naziv, podjetje_naslov: fv.podjetje_naslov || initial.podjetje_naslov }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [business?.id, globalVarsJson]);

  const hasOffers = hasModule(business, "pillar_offers");
  const freeGenLeft = Math.max(0, 5 - (business?.offers_free_generations_used || 0));
  const hasByok = business?.offers_byok_provider && business?.offers_byok_verified_at;

  const handleExtractFromFile = async () => {
    if (!uploadedFile && !pasteText.trim()) { toast.error("Naložite datoteko ali prilepite besedilo"); return; }
    setExtracting(true);
    try {
      let extractedVars = {};
      if (inputMethod === "paste") {
        const res = await offerExtract({ business_id: business.id, file_url: pasteText, file_type: "paste", variables: allVariables });
        extractedVars = res.data?.extracted_values || {};
      } else if (uploadedFile) {
        const ext = uploadedFile.name.split('.').pop().toLowerCase();
        let fileUrl = "";
        if (['mp4', 'mov', 'webm', 'mp3', 'wav', 'm4a'].includes(ext)) {
          const uploaded = await uploadForProcessing(uploadedFile);
          const transcript = await base44.integrations.Core.TranscribeAudio({ audio_url: uploaded.file_url });
          const res = await offerExtract({ business_id: business.id, file_url: transcript, file_type: "transcript", variables: allVariables });
          extractedVars = res.data?.extracted_values || {};
        } else {
          const uploaded = await uploadForProcessing(uploadedFile);
          fileUrl = uploaded.file_url;
          const res = await offerExtract({ business_id: business.id, file_url: fileUrl, file_type: ext, variables: allVariables });
          extractedVars = res.data?.extracted_values || {};
        }
      }
      setFormValues(fv => ({ ...fv, ...extractedVars }));
      toast.success("Podatki so prebrani. Preverite jih.");
      setStep(1);
    } catch (err) {
      toast.error("Branje ni uspelo: " + fnError(err));
    } finally {
      setExtracting(false);
    }
  };

  const handleGenerate = async () => {
    if (!hasOffers) { toast.error("Aktivirajte modul Ponudbe v Naročnini."); return; }
    if (freeGenLeft === 0 && !hasByok) { setShowQuotaModal(true); return; }
    setGenerating(true);
    setStep(2);
    try {
      const res = await offerGenerate({ business_id: business.id, template_id: activeTemplate?.id, kind: "full", resolved_vars: formValues, input_method: inputMethod, ...(srcLeadId ? { lead_id: srcLeadId } : {}), ...(srcCompanyId ? { company_id: srcCompanyId } : {}) });
      if (res.data?.error) throw new Error(res.data.error);
      setGenerationResult(res.data);
      setGenerationId(res.data.generation_id);
      setStep(3);
    } catch (err) {
      const code = fnCode(err);
      if (code === "OFFERS_FREE_QUOTA_REACHED" || code === "BYOK_REQUIRED" || String(err.message).includes("BYOK_REQUIRED")) {
        setShowQuotaModal(true);
        setStep(1);
      } else {
        toast.error("Ponudbe ni bilo mogoče pripraviti: " + fnError(err));
        setStep(1);
      }
    } finally {
      setGenerating(false);
    }
  };

  // Sprejmi predlog: besedilo "prej" zamenjamo s "po" v ponudbi in ponovno izvozimo PDF/DOCX (brez LLM klica, brez kvote).
  const handleImprovement = async (imp, parentId) => {
    if (!generationResult?.output_markdown) return;
    const current = generationResult.output_markdown;
    const before = String(imp.before || "").trim();
    const after = String(imp.after || "").trim();
    let updated = current;
    if (before && current.includes(before)) updated = current.replace(before, after);
    else if (after) updated = current + "\n\n" + after; // če "prej" ni najden dobesedno, dodamo predlog na konec
    const improvements = (generationResult.improvements_suggested || []).map(x => x.section === imp.section ? { ...x, accepted: true } : x);
    setRerendering(true);
    try {
      const res = await offerGenerate({ business_id: business.id, kind: "rerender", parent_id: parentId, output_markdown: updated, improvements_suggested: improvements });
      if (res.data?.error) throw new Error(res.data.error);
      setGenerationResult(r => ({ ...r, ...res.data, improvements_suggested: improvements }));
      toast.success("Izboljšava je vključena, PDF in Word sta posodobljena.");
    } catch (err) {
      toast.error("Napaka: " + fnError(err));
    } finally {
      setRerendering(false);
    }
  };

  const handleRejectImprovement = (imp) => {
    setGenerationResult(r => ({ ...r, improvements_suggested: (r.improvements_suggested || []).filter(x => x.section !== imp.section) }));
  };

  const handleSendEmail = async () => {
    if (!emailForm.to_email.trim()) { toast.error("Vnesite e-poštni naslov prejemnika."); return; }
    setSendingEmail(true);
    try {
      const res = await offerSend({ business_id: business.id, generation_id: generationId, ...emailForm });
      const result = res?.data ?? res;
      if (!result?.success) throw new Error(result?.error || "Strežnik ni potrdil pošiljanja.");
      toast.success(`Ponudba je poslana na ${emailForm.to_email}.`);
      setEmailDialog(false);
    } catch (err) {
      toast.error("Pošiljanje ni uspelo: " + fnError(err));
    } finally {
      setSendingEmail(false);
    }
  };

  const renderField = (v) => {
    const val = formValues[v.key] || "";
    const onChange = (e) => setFormValues(fv => ({ ...fv, [v.key]: e.target.value }));
    if (v.type === "textarea") return <Textarea value={val} onChange={onChange} placeholder={v.placeholder} className="h-20 text-sm" />;
    return <Input type={v.type === "date" ? "date" : v.type === "email" ? "email" : v.type === "phone" ? "tel" : "text"} value={val} onChange={onChange} placeholder={v.placeholder} className="text-sm" />;
  };

  if (!hasOffers) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <AlertCircle className="w-10 h-10 text-amber-500 mb-4" />
        <h2 className="text-xl font-bold mb-2">Ponudbe niso vključene</h2>
        <p className="text-muted-foreground mb-6">Priprava ponudb ni v vašem paketu. Vključite jo v Naročnini.</p>
        <Link to="/nastavitve?tab=billing"><Button className="btn-brand">Vključi ponudbe</Button></Link>
      </div>
    );
  }

  if (activeTemplate?.letterhead_url && activeTemplate?.design) {
    return <DesignOffer business={business} template={activeTemplate} templates={allTemplates} onChooseTemplate={chooseTemplate} leadId={srcLeadId} companyId={srcCompanyId} clientName={crmClientName || ""} source={sourceOffer || null} />;
  }

  return (
    <div className={`${step === 3 ? "max-w-5xl" : "max-w-3xl"} mx-auto space-y-6`}>
      <div className="flex items-center gap-3">
        <Link to="/ponudbe"><Button variant="ghost" size="sm" className="gap-1"><ChevronLeft className="w-4 h-4" />Nazaj</Button></Link>
        <div>
          <h1 className="text-xl font-bold">{editing ? "Spremeni ponudbo" : "Nova ponudba"}</h1>
          {activeTemplate && <p className="text-xs text-muted-foreground mt-0.5">Po vzorcu: {activeTemplate.name}</p>}
        </div>
      </div>

      {/* Step 0: Input method selection */}
      {step === 0 && (
        <div className="space-y-5">
          {/* Vzorec ponudbe: uvoz iz PDF/Word ali izbira obstoječega */}
          <div className="border rounded-xl p-4 bg-card space-y-3">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div className="min-w-0">
                <h2 className="font-semibold">Vzorec ponudbe</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {activeTemplate
                    ? "Nova ponudba bo narejena po tem vzorcu."
                    : "Vzorca še nimate. Naložite svojo obstoječo ponudbo (PDF ali Word), iz nje nastane vzorec za vse naslednje ponudbe."}
                </p>
              </div>
              <Link to="/ponudbe/skener">
                <Button variant={activeTemplate ? "outline" : "default"} size="sm" className="gap-2">
                  <Upload className="w-4 h-4" />Dodaj obstoječo ponudbo
                </Button>
              </Link>
            </div>
            {allTemplates.length > 1 && activeTemplate ? (
              <Select value={activeTemplate.id} onValueChange={chooseTemplate}>
                <SelectTrigger className="text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {allTemplates.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
                </SelectContent>
              </Select>
            ) : activeTemplate ? (
              <p className="text-sm flex items-center gap-2"><FileText className="w-4 h-4 text-primary shrink-0" />{activeTemplate.name}</p>
            ) : null}
          </div>

          <div>
            <h2 className="font-semibold mb-3">Kako želite vnesti podatke o stranki?</h2>
            <div className="grid grid-cols-2 gap-3">
              {INPUT_METHODS.map(m => (
                <div
                  key={m.key}
                  className={`border rounded-xl p-4 cursor-pointer transition-all ${inputMethod === m.key ? "border-primary bg-primary/5" : "hover:border-primary/40"}`}
                  onClick={() => setInputMethod(m.key)}
                >
                  <p className="font-semibold text-sm">{m.label}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{m.desc}</p>
                </div>
              ))}
            </div>
          </div>

          {(inputMethod === "ocr" || inputMethod === "transcript") && (
            <div className="border-2 border-dashed rounded-xl p-6 text-center">
              <input type="file" id="offer-upload" className="hidden"
                accept={inputMethod === "ocr" ? ".jpg,.jpeg,.png" : ".mp4,.mov,.webm,.mp3,.wav,.m4a"}
                onChange={(e) => setUploadedFile(e.target.files?.[0])} />
              <label htmlFor="offer-upload" className="cursor-pointer">
                {uploadedFile ? (
                  <div className="flex flex-col items-center gap-2">
                    <CheckCircle className="w-6 h-6 text-primary" />
                    <p className="text-sm font-medium">{uploadedFile.name}</p>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-2 text-muted-foreground">
                    <Upload className="w-6 h-6" />
                    <p className="text-sm">{inputMethod === "ocr" ? "Naloži sliko (JPG, PNG)" : "Naloži posnetek (MP4, MOV, MP3)"}</p>
                  </div>
                )}
              </label>
            </div>
          )}

          {inputMethod === "paste" && (
            <Textarea value={pasteText} onChange={(e) => setPasteText(e.target.value)} placeholder="Prilepite e-pošto stranke ali svoje zapiske. Iz besedila preberemo ime stranke, storitev in ceno." className="h-32 text-sm" />
          )}

          <div className="flex gap-3">
            {inputMethod === "form" ? (
              <Button onClick={() => setStep(1)} className="gap-2">Nadaljuj <ChevronRight className="w-4 h-4" /></Button>
            ) : (
              <Button onClick={handleExtractFromFile} disabled={extracting || (!uploadedFile && !pasteText.trim())} className="gap-2">
                {extracting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ChevronRight className="w-4 h-4" />}
                Preberi podatke
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Step 1: Form review */}
      {step === 1 && (
        <div className="space-y-5">
          <div><h2 className="font-semibold">{editing ? "Popravite, kar želite spremeniti" : "Preverite in dopolnite podatke"}</h2><p className="text-sm text-muted-foreground mt-0.5">{editing ? "Vpisani so podatki prejšnje ponudbe. Nastane nova ponudba, prejšnja ostane shranjena." : "Polja z zvezdico so obvezna. Ponudbo boste najprej videli, šele nato jo prenesete ali pošljete."}</p></div>
          <div className="border rounded-xl p-5 space-y-4 bg-card">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {allVariables.map(v => (
                <div key={v.key} className="space-y-1.5">
                  <label className="text-xs font-medium flex items-center gap-1">
                    {v.label}
                    {v.required && <span className="text-red-500">*</span>}
                    {formValues[v.key] && inputMethod !== "form" && (
                      <Badge className="bg-emerald-50 text-emerald-700 border-0 text-[10px] px-1.5 h-4 ml-1">Prebrano</Badge>
                    )}
                  </label>
                  {renderField(v)}
                </div>
              ))}
            </div>
            <OfferCosts key={business?.id} price={String(formValues.cena || "")}
              onApply={cents=>setFormValues(old=>({...old,cena:priceText(cents)}))} />
          </div>
          <div className="flex gap-3">
            {!editing && <Button variant="outline" onClick={() => setStep(0)} className="gap-1"><ChevronLeft className="w-4 h-4" />Nazaj</Button>}
            <Button onClick={handleGenerate} disabled={generating} className="gap-2 flex-1 btn-brand">
              {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
              {editing ? "Pripravi spremenjeno ponudbo" : "Pripravi ponudbo"}
            </Button>
          </div>
        </div>
      )}

      {/* Step 2: Generating */}
      {step === 2 && (
        <div className="flex flex-col items-center py-16 gap-4">
          <Loader2 className="w-10 h-10 animate-spin text-primary" />
          <p className="font-medium">Pripravljam ponudbo …</p>
          <p className="text-sm text-muted-foreground">Traja do ene minute. Strani ne zapirajte.</p>
        </div>
      )}

      {/* Step 3: Result */}
      {step === 3 && generationResult && (
        <div className="space-y-5">
          {/* Najprej predogled, nad njim jasni gumbi */}
          <div className="card-elevated p-4 flex items-center gap-3 flex-wrap">
            <div className="flex-1 min-w-[200px] flex items-center gap-2">
              <CheckCircle className="w-5 h-5 text-emerald-600 shrink-0" />
              <div><p className="font-semibold">Ponudba je pripravljena</p><p className="text-xs text-muted-foreground">Preberite jo spodaj. Če kaj ni prav, kliknite »Spremeni ponudbo«.</p></div>
            </div>
            <Button size="lg" className="btn-brand gap-2 text-base" onClick={() => setStep(1)}><Pencil className="w-4 h-4" />Spremeni ponudbo</Button>
            {generationResult.output_pdf_url && (
              <a href={generationResult.output_pdf_url} target="_blank" rel="noreferrer"><Button size="lg" variant="outline" className="gap-2"><Download className="w-4 h-4" />Prenesi PDF</Button></a>
            )}
            {generationResult.output_docx_url && (
              <a href={generationResult.output_docx_url} target="_blank" rel="noreferrer"><Button size="lg" variant="outline" className="gap-2"><Download className="w-4 h-4" />Prenesi Word</Button></a>
            )}
            <Button size="lg" variant="outline" className="gap-2" onClick={() => { setEmailForm({ to_email: "", subject: `Ponudba — ${business?.name || ""}`, message: "" }); setEmailDialog(true); }}><Mail className="w-4 h-4" />Pošlji po e-pošti</Button>
          </div>

          <OfferPreview markdown={generationResult.output_markdown} />

          {/* Improvements */}
          {(generationResult.improvements_suggested || []).length > 0 && (
            <div className="space-y-3">
              <div><h3 className="font-semibold">Predlogi, kako bi bila ponudba boljša</h3><p className="text-sm text-muted-foreground">Po želji. »Sprejmi« zamenja besedilo v ponudbi.</p></div>
              {generationResult.improvements_suggested.map((imp, i) => (
                <div key={i} className={`border rounded-xl p-4 space-y-3 ${imp.accepted ? "bg-emerald-50 border-emerald-200" : "bg-card"}`}>
                  <div className="flex items-center justify-between">
                    <Badge variant="outline" className="text-xs">{imp.section}</Badge>
                    {imp.accepted && <Badge className="bg-emerald-100 text-emerald-700 border-0 text-xs">Sprejeto</Badge>}
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="space-y-1">
                      <p className="font-medium text-muted-foreground">Prej:</p>
                      <p className="text-muted-foreground line-clamp-3">{imp.before}</p>
                    </div>
                    <div className="space-y-1">
                      <p className="font-medium text-primary">Po:</p>
                      <p className="line-clamp-3">{imp.after}</p>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground italic">{imp.rationale}</p>
                  {!imp.accepted && (
                    <div className="flex gap-2">
                      <Button size="sm" className="gap-1 h-7 text-xs" disabled={rerendering} onClick={() => handleImprovement(imp, generationId)}>{rerendering ? <Loader2 className="w-3 h-3 animate-spin" /> : <ThumbsUp className="w-3 h-3" />}Sprejmi</Button>
                      <Button size="sm" variant="ghost" className="gap-1 h-7 text-xs" onClick={() => handleRejectImprovement(imp)}><ThumbsDown className="w-3 h-3" />Zavrni</Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* E-mail dialog */}
      <Dialog open={emailDialog} onOpenChange={setEmailDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Pošlji ponudbo po e-pošti</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Prejemnik (e-pošta) *</Label>
              <Input type="email" value={emailForm.to_email} onChange={(e) => setEmailForm({ ...emailForm, to_email: e.target.value })} placeholder="stranka@podjetje.si" />
            </div>
            <div className="space-y-1.5">
              <Label>Zadeva</Label>
              <Input value={emailForm.subject} onChange={(e) => setEmailForm({ ...emailForm, subject: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label>Sporočilo (neobvezno)</Label>
              <Textarea value={emailForm.message} onChange={(e) => setEmailForm({ ...emailForm, message: e.target.value })} placeholder="Spoštovani, v prilogi vam pošiljamo ponudbo …" className="h-24 text-sm" />
            </div>
            <p className="text-xs text-muted-foreground">
              {business?.email_provider === "smtp" && business?.smtp_host ? "Poslano bo iz vašega e-poštnega predala, ponudba bo v priponki (PDF ali Word)." : "Pred pošiljanjem povežite predal SMTP v Nastavitvah pod Povezave."}
            </p>
          </div>
          <div className="flex gap-2 justify-end mt-2">
            <Button variant="outline" onClick={() => setEmailDialog(false)}>Prekliči</Button>
            <Button onClick={handleSendEmail} disabled={sendingEmail || business?.email_provider !== "smtp" || !business?.smtp_host || !business?.smtp_user}>{sendingEmail ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Mail className="w-4 h-4 mr-2" />}Pošlji</Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Quota modal */}
      <Dialog open={showQuotaModal} onOpenChange={setShowQuotaModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Porabili ste 5 brezplačnih ponudb</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">Za nove ponudbe odprite nastavitve ponudb. Obstoječe ponudbe ostanejo shranjene.</p>
          <div className="flex gap-3 mt-2">
            <Link to="/ponudbe/nastavitve" className="flex-1">
              <Button className="w-full btn-brand" onClick={() => setShowQuotaModal(false)}>Odpri nastavitve ponudb</Button>
            </Link>
            <Button variant="outline" onClick={() => setShowQuotaModal(false)}>Zapri</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}