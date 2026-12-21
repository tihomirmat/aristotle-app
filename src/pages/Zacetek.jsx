import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { createPortal } from "react-dom";
import { Calculator, CheckSquare, QrCode, Plus, Trash2, Printer, Download } from "lucide-react";
import { useBusiness } from "@/lib/business-context";
import { hasModule } from "@/lib/entitlements";
import { featureOn } from "@/lib/features";
import { Button } from "@/components/ui/button";
import { estimate, reviewCode } from "@/lib/quickTools";
import OfferCosts from "@/components/ponudbe/OfferCosts";
import { taskList } from "@/lib/taskList";

const input = "mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm text-foreground";
const money = new Intl.NumberFormat("sl-SI", { style: "currency", currency: "EUR" });
const eur = n => money.format(n / 100);
const number = n => (n / 100).toLocaleString("sl-SI");
const example = () => [{name:"Oblikovanje letaka", qty:"2", price:"150"}, {name:"Priprava za tisk",qty:"1",price:"50"}];
const blank = () => ({name:"",qty:"1",price:""});

function Calculation({ company, visible }) {
  const [revision, resetCosts] = useState(0);
  const [rows, setRows] = useState(example);
  const [discount, setDiscount] = useState("10");
  const result = estimate(rows, discount);
  const change = (i, key, value) => setRows(old => old.map((r,j) => i === j ? {...r, [key]:value} : r));
  return <section className="space-y-5">
    <div className="flex flex-wrap gap-3 justify-between items-center">
      <div><h2 className="!text-xl">Informativni izračun</h2>
      <p className="text-sm text-muted-foreground mt-1">Vnesite storitve brez podatkov o stranki. Vsi zneski so brez DDV.</p></div>
      <Button variant="outline" onClick={()=>{setRows([blank()]); setDiscount("0"); resetCosts(n=>n+1);}}>Prazen izračun</Button>
    </div>
    {rows.map((r,i) => <div key={i} className="grid grid-cols-2 md:grid-cols-[minmax(0,1fr)_6rem_8rem_3rem] gap-3 items-end">
      <label className="text-sm col-span-2 md:col-span-1">Storitev {i+1}<input autoComplete="off" className={input} value={r.name} maxLength={100} onChange={e=>change(i,"name",e.target.value)}/></label>
      <label className="text-sm">Količina<input inputMode="decimal" className={input} value={r.qty} maxLength={10} onChange={e=>change(i,"qty",e.target.value)}/></label>
      <label className="text-sm">Cena na enoto (€)<input inputMode="decimal" className={input} value={r.price} maxLength={10} onChange={e=>change(i,"price",e.target.value)}/></label>
      <Button variant="outline" disabled={rows.length===1} aria-label={"Odstrani postavko "+(i+1)} onClick={()=>setRows(rows.filter((_,j)=>i!==j))}><Trash2 size={16}/></Button>
    </div>)}
    <div className="flex flex-wrap gap-3 justify-between items-end">
      <Button variant="outline" disabled={rows.length>=20} onClick={()=>setRows([...rows,blank()])}><Plus size={16} className="mr-2"/>Dodaj postavko</Button>
      <label className="text-sm w-32">Popust (%)<input className={input} inputMode="decimal" value={discount} maxLength={6} onChange={e=>setDiscount(e.target.value)}/></label>
    </div>
    <div aria-live="polite" className="rounded-xl bg-muted/50 p-4">
      {result ? <><div className="text-sm text-muted-foreground">Vmesni seštevek {eur(result.subtotal)} · Popust {eur(result.saving)}</div>
        <div className="font-bold text-xl mt-1">Skupaj brez DDV {eur(result.total)}</div></> :
        <p>Vpišite storitev, količino od 0,01 do 1000, ceno od 0 do 100.000 € in popust od 0 do 100 %. Vpišite največ dve decimalki. Izpustite ločila za tisočice.</p>}
    </div>
    <OfferCosts key={revision} locked price={result ? (result.subtotal/100).toFixed(2) : ""} reduction={discount}/>
    <Button className="btn-brand" disabled={!result} onClick={()=>window.print()}><Printer size={16} className="mr-2"/>Natisni ali shrani PDF</Button>
    {visible && result && typeof document !== "undefined" && createPortal(<article className="biro-print">
      <style>{`.biro-print{display:none}@media print{body>:not(.biro-print){display:none!important}body>.biro-print{display:block;color:#111;background:white;padding:8mm;font:12pt/1.5 sans-serif} .biro-print h1{font-size:20pt;margin:6mm 0} .biro-print section{break-inside:avoid;overflow-wrap:anywhere;border-bottom:1px solid #ccc;padding:3mm 0}}`}</style>
      <strong>{company}</strong><h1>Informativni izračun</h1>
      <p>{new Date().toLocaleDateString("sl-SI")} · Vsi zneski so brez DDV.</p>
      {result.lines.map((line,i)=><section key={i}><strong>{line.name}</strong><div>{number(line.qty)} × {eur(line.price)} = {eur(line.amount)}</div></section>)}
      <section>Vmesni seštevek {eur(result.subtotal)}<br/>Popust ({number(result.rate)} %) {eur(result.saving)}<br/><strong>Skupaj brez DDV {eur(result.total)}</strong></section>
    </article>,document.body)}
  </section>;
}

function samples() {
  const today = new Date();
  const due = d => new Date(today.getFullYear(),today.getMonth(),today.getDate()+d,10).toISOString();
  return [
    {id:"1", title:"Preveri cene za letak", status:"open", due_at:due(0)},
    {id:"2", title:"Pripravi osnutek ponudbe", status:"open", due_at:due(1)},
    {id:"3", title:"Preglej vzorec za tisk", status:"open", due_at:null}
  ];
}
function Practice() {
  const [tasks,setTasks] = useState(samples);
  const [title,setTitle] = useState("");
  const { groups, done } = taskList(tasks);
  const toggle = id => setTasks(old=>old.map(t=>t.id!==id?t:{...t,status:t.status==="open"?"done":"open",done_at:t.status==="open"?new Date().toISOString():null}));
  return <section className="space-y-5">
    <h2 className="!text-xl">Poskusna opravila</h2>
    <p className="text-sm text-muted-foreground">Označite opravljeno nalogo ali jo vrnite na seznam. Te naloge ostanejo samo na tej strani in ne pridejo v jutranji povzetek.</p>
    <form className="flex items-end gap-2 flex-wrap" onSubmit={e=>{ e.preventDefault(); if (!title.trim()) return;
      setTasks([...tasks,{id:String(tasks.length+1),title:title.trim(),status:"open",due_at:new Date().toISOString()}]); setTitle("");
    }}>
      <label className="flex-1 min-w-36 text-sm">Novo poskusno opravilo za danes<input autoComplete="off" className={input} maxLength={100} value={title} onChange={e=>setTitle(e.target.value)}/></label>
      <Button className="btn-brand" type="submit" disabled={!title.trim()}>Dodaj</Button>
    </form>
    {Object.entries({"Zamuja":groups.overdue,"Danes":groups.today,"Naslednjih 7 dni":groups.week,"Brez roka":groups.later,"Opravljeno":done}).map(([label,items])=>items.length>0&&<div key={label}>
      <h3 className="!text-sm mb-1 text-muted-foreground">{label} ({items.length})</h3>
      {items.map(t=><label key={t.id} className="flex gap-3 items-center border-b py-3 cursor-pointer break-all">
        <input type="checkbox" className="h-5 w-5 shrink-0" checked={t.status==="done"} onChange={()=>toggle(t.id)}/>
        <span className={t.status==="done"?"line-through text-muted-foreground":""}>{t.title}</span>
      </label>)}
    </div>)}
    <div className="flex flex-wrap gap-4 items-center"><Button variant="outline" onClick={()=>{setTasks(samples());setTitle("");}}>Ponastavi primer</Button>
    <Link to="/opravila" className="text-sm underline">Odpri prava opravila v BIRO 2 →</Link></div>
  </section>;
}

function Review({url,company}) {
  const code = useMemo(()=>reviewCode(url),[url]);
  const svg = React.useRef(null);
  function download() {
    const blob = new Blob([new XMLSerializer().serializeToString(svg.current)],{type:"image/svg+xml;charset=utf-8"});
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "google-ocena.svg";
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  }
  return <section className="space-y-4">
    <h2 className="!text-xl">Google ocene · {company}</h2>
    {code ? <div className="flex gap-6 flex-wrap items-center">
      <svg ref={svg} xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Koda QR za Google ocene" viewBox={"0 0 "+code.side+" "+code.side} width="240" height="240" shapeRendering="crispEdges">
        <rect width="100%" height="100%" fill="white"/><path d={code.path} fill="black"/>
      </svg>
      <div className="flex-1 min-w-[min(100%,14rem)] space-y-4">
        <p>Za pult ali letak lahko uporabite besedilo »Kako ste bili zadovoljni z našo storitvijo? Delite svojo izkušnjo na Googlu.«</p>
        <p className="text-sm text-muted-foreground">Pred tiskom s telefonom preverite, ali se odpre pravi profil. Stranka se sama odloči za oceno.</p>
        <p className="text-sm break-all">{url}</p>
        <Button className="btn-brand" onClick={download}><Download size={16} className="mr-2"/>Prenesi QR (SVG)</Button>
      </div>
    </div> : <p>Za kodo QR potrebujete veljavno povezavo do Google ocen. <Link className="underline" to="/ocene">Uredi povezavo</Link></p>}
  </section>;
}

function Tools({ business }) {
  const [active,setActive] = useState("tasks");
  const offers = featureOn(business,"offers") && hasModule(business,"pillar_offers");
  const reviews = featureOn(business,"reviews") && hasModule(business,"pillar_reviews");
  const items = [{id:"tasks",label:"Opravila",icon:CheckSquare},
    ...(offers?[{id:"offer",label:"Izračun ponudbe",icon:Calculator}]:[]),
    ...(reviews?[{id:"qr",label:"QR za ocene",icon:QrCode}]:[])];
  const current = items.some(i=>i.id===active)?active:"tasks";
  return <div className="max-w-4xl mx-auto space-y-5">
    <div><h1>Hitri začetek</h1>
      <p className="text-muted-foreground mt-2">Brez pošiljanja sporočil in vpisa v CRM. Vnosi se izbrišejo ob osvežitvi ali odhodu s strani.</p></div>
    <div className="flex flex-wrap gap-2">{items.map(({id,label,icon:Icon})=><Button key={id} aria-pressed={current===id} variant={current===id?"default":"outline"} onClick={()=>setActive(id)}><Icon size={16} className="mr-2"/>{label}</Button>)}</div>
    <div className="card-elevated p-4 sm:p-6">
      <div hidden={current!=="tasks"}><Practice/></div>
      {offers && <div hidden={current!=="offer"}><Calculation company={business.name} visible={current==="offer"}/></div>}
      {reviews && current==="qr" && <Review company={business.name} url={business.google_review_link}/>}
    </div>
  </div>;
}
export default function Zacetek() {
  const { business } = useBusiness();
  return business ? <Tools key={business.id} business={business}/> : <p>Nalaganje podjetja …</p>;
}
