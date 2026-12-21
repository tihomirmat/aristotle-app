import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Download, Loader2, ShieldCheck, Archive } from "lucide-react";
import { toast } from "sonner";
import { dataExport } from "@/functions/dataExport";
import { fnError } from "@/lib/fn-error";

// Nastavitve → Vaši podatki: prenos vseh podatkov (ZIP: Excel + JSON) in mesečna varnostna kopija.
const fmtDate = (d) => (d ? new Date(d).toLocaleString("sl-SI", { day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "");
const fmtSize = (b) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round((b || 0) / 1024))} kB`);
const LABELS = { stranke: "strank", sporocila: "sporočil", ponudbe: "ponudb", racuni: "računov", casovnica: "dogodkov" };

export default function DataTab({ business }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(null); // "new" | export id
  const { data: exports = [] } = useQuery({
    queryKey: ["data-exports", business?.id],
    queryFn: () => base44.entities.DataExport.filter({ business_id: business.id }, "-created_date", 10),
    enabled: !!business?.id,
  });

  const open = (url) => { const a = document.createElement("a"); a.href = url; a.rel = "noopener"; a.click(); };

  const createNow = async () => {
    setBusy("new");
    try {
      const res = await dataExport({ action: "create", business_id: business.id });
      const d = res?.data ?? res;
      if (d?.error) throw new Error(d.error);
      open(d.url);
      toast.success("Kopija je pripravljena — prenos se je začel.");
      qc.invalidateQueries({ queryKey: ["data-exports", business.id] });
    } catch (e) { toast.error("Kopije ni bilo mogoče pripraviti: " + fnError(e)); }
    finally { setBusy(null); }
  };

  const download = async (ex) => {
    setBusy(ex.id);
    try {
      const res = await dataExport({ action: "download", export_id: ex.id });
      const d = res?.data ?? res;
      if (d?.error) throw new Error(d.error);
      open(d.url);
    } catch (e) { toast.error("Prenos ni uspel: " + fnError(e)); }
    finally { setBusy(null); }
  };

  const toggleMonthly = async (v) => {
    try {
      await base44.entities.Business.update(business.id, { monthly_export_enabled: v });
      qc.invalidateQueries({ queryKey: ["business"] });
      toast.success(v ? "Mesečna kopija je vklopljena." : "Mesečna kopija je izklopljena.");
    } catch (e) { toast.error("Ni shranjeno: " + fnError(e)); }
  };

  const summary = (c = {}) => Object.entries(LABELS).filter(([k]) => c[k]).map(([k, l]) => `${c[k]} ${l}`).join(" · ");

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-5 items-start">
      <div className="bg-card border rounded-xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="font-semibold">Prenesite vse svoje podatke</h3>
            <p className="text-sm text-muted-foreground mt-1">Stranke, podjetja, sporočila, časovnica, ponudbe, računi, termini in nastavitve — v eni datoteki ZIP. Odprete jo v Excelu.</p>
          </div>
          <Button className="btn-brand shrink-0" onClick={createNow} disabled={busy === "new"}>
            {busy === "new" ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Download className="w-4 h-4 mr-2" />}
            {busy === "new" ? "Pripravljam …" : "Prenesi zdaj"}
          </Button>
        </div>

        <div>
          <p className="text-xs uppercase tracking-wide text-muted-foreground font-semibold mb-2">Shranjene kopije</p>
          {exports.length === 0 ? (
            <p className="text-sm text-muted-foreground">Še ni kopij. Prva mesečna kopija bo pripravljena 2. v mesecu.</p>
          ) : (
            <div className="divide-y border rounded-lg">
              {exports.map((ex) => (
                <div key={ex.id} className="flex items-center gap-3 px-3 py-2.5">
                  <Archive className="w-4 h-4 text-muted-foreground shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{fmtDate(ex.created_date)} <span className="text-xs font-normal text-muted-foreground">· {ex.trigger === "monthly" ? "mesečna" : "ročna"} · {fmtSize(ex.size_bytes)}</span></p>
                    <p className="text-xs text-muted-foreground truncate">{summary(ex.counts)}</p>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => download(ex)} disabled={busy === ex.id}>
                    {busy === ex.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                    <span className="ml-1.5">Prenesi</span>
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="space-y-5">
        <div className="bg-card border rounded-xl p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-semibold text-sm">Mesečna varnostna kopija</h3>
              <p className="text-xs text-muted-foreground mt-1">Vsakega 2. v mesecu pripravimo kopijo in vam pošljemo obvestilo. Hranimo zadnje 3.</p>
            </div>
            <Switch checked={business?.monthly_export_enabled !== false} onCheckedChange={toggleMonthly} />
          </div>
        </div>
        <div className="rounded-xl bg-muted/40 p-4 text-xs text-muted-foreground flex gap-2.5">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <p>Kopija je shranjena zasebno. Po prijavi lahko ustvarite povezavo za prenos, ki velja 5 minut. Ne posredujte je drugim. Gesla predalov in ključi niso v kopiji. Datoteke (PDF) so v kopiji kot povezave.</p>
        </div>
      </div>
    </div>
  );
}
