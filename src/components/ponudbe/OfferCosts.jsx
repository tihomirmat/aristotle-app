import React, { useState } from "react";
import { Calculator, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { costs, priceText } from "@/lib/offerCosts";

const amount = new Intl.NumberFormat("sl-SI",{style:"currency",currency:"EUR"});
const money = c => amount.format(c/100);
const pct = n => n.toLocaleString("sl-SI",{minimumFractionDigits:2,maximumFractionDigits:2})+" %";
const initial = {method:"hourly",hourly:"",monthly:"",capacity:"",hours:"",material:"0",external:"0",other:"0",target:"30"};
const input = "mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm text-foreground";
function Field({label,value,change,hint=""}) {
  return <label className="block text-xs font-medium min-w-0">{label}
    <input className={input} value={value} inputMode="decimal" autoComplete="off" placeholder={hint}
      onChange={e=>change(e.target.value)}/>
  </label>;
}

// Internal data is held only by this component. onApply receives integer sale cents only.
export default function OfferCosts({ price="", onApply=null, locked=false, reduction="0", expanded=false, disabled=false }) {
  const [values,setValues] = useState(initial);
  const [override,setOverride] = useState(null);
  const [discount,setDiscount] = useState("0");
  const [note,setNote] = useState("");
  const [applied,setApplied] = useState("");
  const [open,setOpen] = useState(expanded);
  const sale = locked || override===null ? price : override;
  const rate = locked ? reduction : discount;
  const r = costs(values,sale,rate);
  const unit = costs({...initial,method:"monthly",monthly:values.monthly,capacity:values.capacity,hours:"0"},"0","0");
  const change = (key,value) => { setValues(old=>({...old,[key]:value})); setNote(""); };
  const entry = (key,label,hint="") => <Field label={label} value={values[key]} change={value=>change(key,value)} hint={hint}/>;
  const choose = cents => { setOverride(priceText(cents)); setDiscount("0"); setNote(""); };
  const apply = () => {
    if (!onApply || !r?.net) return;
    if (onApply(r.net)===false) { setApplied(""); setNote("Skrajšajte posebnosti ponudbe in poskusite znova."); return; }
    setOverride(null); setDiscount("0"); setApplied(priceText(r.net)); setNote("Končna cena je vpisana v ponudbo. Preverite jo pred izdajo.");
  };
  const panel = <div className="space-y-4">
    <p className="text-xs text-muted-foreground">Interni izračun brez DDV. Stroški in marža ostanejo v tem prikazu in se ob odhodu izbrišejo.</p>
    <div className="flex flex-wrap gap-2">
      {["hourly","monthly"].map(method=><Button key={method} type="button" size="sm" variant={values.method===method?"default":"outline"}
        aria-pressed={values.method===method} onClick={()=>change("method",method)}>{method==="hourly"?"Poznam strošek ure":"Izračun iz mesečnih stroškov"}</Button>)}
    </div>
    {values.method==="monthly" && <div className="space-y-2">
      <div className="grid gap-3 sm:grid-cols-2">{entry("monthly","Vsi mesečni stroški (€)","3500")}{entry("capacity","Zaračunljive ure na mesec","100")}</div>
      <p className="text-xs text-muted-foreground">Vključite plače in stalne stroške. Spodaj dodajte le stroške, ki tu še niso zajeti.</p>
    </div>}
    <div className="grid grid-cols-2 gap-3">
      {values.method==="hourly" ? entry("hourly","Strošek ure (€)","35") :
        <div className="text-xs font-medium">Strošek ure<div className="text-base mt-3">{unit ? money(unit.hourly) : "—"}</div></div>}
      {entry("hours","Ure za projekt","25")}
      {entry("material","Material in licence (€)")}{entry("external","Podizvajalci (€)")}
      {entry("other","Drugi stroški (€)")}{entry("target","Ciljna marža (%)")}
    </div>
    {locked ? <p className="text-sm">Cena in popust sta povzeta iz zgornjih postavk.</p> :
      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Prodajna cena pred popustom (€)" value={sale} hint="1500" change={v=>{setOverride(v);setNote("");}}/>
          <Field label="Poskusni popust (%)" value={rate} change={v=>{setDiscount(v);setNote("");}}/>
        </div>
        {override!==null && price && <button type="button" className="underline text-xs" onClick={()=>{setOverride(null);setDiscount("0");setNote("");}}>Vrni izhodiščno ceno ({price} €)</button>}
      </div>}
    {!r ? <p className="text-sm text-muted-foreground">Vnesite stroške in ure brez ločil za tisočice. Za projekt brez dela vpišite 0 pri urah in strošku ure. Uporabite največ dve decimalki, ciljno maržo pod 100 % in pri mesečnem izračunu več kot 0 zaračunljivih ur.</p> :
      <div className="space-y-3" aria-live="polite">
        <dl className="grid gap-3 grid-cols-2 rounded-xl bg-muted/60 p-4 text-sm">
          {[["Strošek projekta",money(r.cost)],["Cena za ciljno maržo",money(r.minimum)],
            ["Po popustu",r.net===null?"—":money(r.net)],["Razlika po stroških",r.gain===null?"—":money(r.gain)],
            ["Marža",r.margin===null?"—":pct(r.margin)],["Največji popust za cilj",r.maxDiscount===null?"—":pct(r.maxDiscount/100)]].map(([label,val])=>
            <div key={label} className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="font-semibold mt-1 break-words tabular-nums">{val}</dd></div>)}
        </dl>
        {r.net===null ? <p className="text-sm">{locked?"Preverite postavke in popust.":"Vpišite veljavno prodajno ceno in popust od 0 do 100 %."}</p> :
          <p className={"rounded-lg p-3 text-sm font-medium "+(r.meets?"bg-emerald-50 text-emerald-900":"bg-amber-50 text-amber-900")}>
            {r.meets?"Ciljna marža je dosežena.":r.net===0?"Pri ničelni ceni marža ni določena.":(r.gain<0?"Izguba. ":"")+"Za ciljno maržo zvišajte končno ceno za "+money(r.minimum-r.net)+"."}
          </p>}
        {!locked && <div className="flex gap-2 flex-wrap">
          {r.minimum>0 && r.minimum<=999999999 && <Button type="button" variant="outline" onClick={()=>choose(r.minimum)}>Nastavi ciljno ceno</Button>}
          {onApply && <Button type="button" disabled={disabled || !r.net} onClick={apply}>Vpiši končno ceno v ponudbo</Button>}
        </div>}
        {onApply && <p className="text-xs text-muted-foreground">Prenese se le znesek po popustu. Če je popust že naveden v besedilu ponudbe, preverite, da se ne upošteva dvakrat.</p>}
        {note && (!applied || applied===price) && <p role="status" className="text-sm font-semibold">{note}</p>}
      </div>}
    <button type="button" className="text-sm underline" onClick={()=>{setValues(initial);setOverride(null);setDiscount("0");setNote("");}}>Ponastavi izračun</button>
  </div>;
  if (expanded) return <div className="print:hidden">{panel}</div>;
  return <section className="rounded-xl border bg-card print:hidden">
    <button type="button" aria-expanded={open} onClick={()=>setOpen(!open)} className="flex w-full p-4 gap-2 items-center text-sm font-semibold text-left">
      <Calculator className="text-primary shrink-0" size={17}/>Stroški in marža
      <ChevronDown size={16} className={"ml-auto shrink-0 "+(open?"rotate-180":"")}/>
    </button>
    {open && <div className="p-4 pt-0">{panel}</div>}
  </section>;
}
