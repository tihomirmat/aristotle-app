import React, { useState } from "react";
import OfferCosts from "@/components/ponudbe/OfferCosts";
import { priceText } from "@/lib/offerCosts";

export default function OfferAnalysis({offers, loading, failed}) {
  const [id,setId] = useState("");
  const choice = offers.find(o=>o.id===id);
  const accepted = offers.filter(o=>o.offer_status==="accepted");
  const rejected = offers.filter(o=>o.offer_status==="rejected").length;
  const decided = accepted.length+rejected;
  const known = accepted.filter(o=>Number.isFinite(o.amount) && o.amount>=0);
  const sum = known.reduce((n,o)=>n+Math.round(o.amount*100),0);
  const euro = value=>value.toLocaleString("sl-SI",{style:"currency",currency:"EUR"});
  const source = Number.isFinite(choice?.amount) ? priceText(Math.round(choice.amount*100)) : "";
  return <section className="space-y-5 print:hidden">
    {loading ? <p>Nalagam ponudbe …</p> : failed ? <p role="alert">Ponudb ni bilo mogoče naložiti. Ceno lahko vnesete ročno.</p> :
      <div className="space-y-2">
        <dl className="grid gap-3 sm:grid-cols-3">
          {[
            ["Sprejete ponudbe",String(accepted.length),"Vseh prikazanih ponudb je "+offers.length+"."],
            ["Vrednost sprejetih",known.length?euro(sum/100):"—",known.length!==accepted.length?"Manjkajoči zneski so izpuščeni.":"Po zneskih na ponudbah."],
            ["Delež sprejetih",decided?(100*accepted.length/decided).toLocaleString("sl-SI",{maximumFractionDigits:1})+" %":"—","Med sprejetimi in zavrnjenimi."]
          ].map(([label,val,hint])=><div key={label} className="card-elevated p-4">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="text-xl font-semibold my-1 break-words">{val}</dd>
            <dd className="text-xs text-muted-foreground">{hint}</dd>
          </div>)}
        </dl>
        <p className="text-xs text-muted-foreground">Pregled zajema uspešno pripravljene ponudbe med zadnjimi 50 zapisi. Vsaka različica šteje posebej. Plačila se tu ne spremljajo.</p>
      </div>}
    <div className="card-elevated p-4 sm:p-6 space-y-4 max-w-3xl">
      <h2 className="!text-xl">Stroški in marža</h2>
      {offers.length>0 && !failed && <div>
        <label className="text-sm font-medium">Izhodišče izračuna
          <select className="block rounded-lg border bg-background p-2 w-full mt-1 text-sm" value={choice?.id||""} onChange={e=>setId(e.target.value)}>
            <option value="">Ročni vnos cene</option>
            {offers.map((o,i)=><option key={o.id} value={o.id}>{i+1}. {o.client_name || o.resolved_vars_json?.stranka_naziv || "Ponudba"} · {o.created_date?new Date(o.created_date).toLocaleDateString("sl-SI"):""} · {Number.isFinite(o.amount)?euro(o.amount):"brez cene"}</option>)}
          </select>
        </label>
        <p className="text-xs text-muted-foreground mt-1">Preverite, da je izbrani znesek brez DDV. Zamenjava ponudbe ponastavi poskusni izračun. Shranjena ponudba ostane nespremenjena.</p>
      </div>}
      <OfferCosts key={choice?.id || "manual"} price={source} expanded/>
    </div>
  </section>;
}
