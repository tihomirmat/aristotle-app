import React, { useEffect, useRef, useState } from "react";
import { Mic, Square, Volume2, X, ArrowRight, AudioLines } from "lucide-react";
import { FEATURES, featureOn } from "@/lib/features";
import { modulesFromSpeech, profileChanges, questions } from "@/lib/biroSetup";
import { base44 } from "@/api/base44Client";
import { useQueryClient } from "@tanstack/react-query";

const btn="inline-flex items-center gap-2 rounded-xl border bg-background px-4 py-2.5 text-sm font-medium hover:bg-muted disabled:opacity-50";
const primary="btn-brand rounded-xl px-4 py-3 text-sm font-medium inline-flex items-center gap-2 disabled:opacity-50";
export default function BiroSetup({initial, onApply=null}) {
  const [step,go]=useState(-1);
  const [answers,setAnswers]=useState({});
  const [modules,setModules]=useState(null);
  const [note,tell]=useState("");
  const [recording,setRecording]=useState(false);
  const [local,setLocal]=useState(false);
  const [saving,setSaving]=useState(false);
  const mic=useRef(null);
  const qc=useQueryClient();
  const review=step===questions.length;
  const [field,label,question,max]=questions[step]||[];
  const options=modules??FEATURES.filter(f=>onApply ? initial.enabled_features?.includes(f.key) : featureOn(initial,f.key)).map(f=>f.key);
  const stop=()=>{
    const r=mic.current;
    mic.current=null;
    if(r){r.onend=r.onresult=r.onerror=null; r.abort();}
    window.speechSynthesis?.cancel();
  };
  useEffect(()=>{
    // Samo nameščeni lokalni slovenski model. Brez omrežnega prepoznavanja ali prenosa modelov.
    const S=window["SpeechRecognition"];
    let live=true;
    if(S?.available && "processLocally" in S.prototype) {
      Promise.resolve().then(()=>S.available({langs:["sl-SI"],processLocally:true}))
        .then(s=>{if(live && s==="available")setLocal(true);}).catch(()=>{});
    }
    return ()=>{live=false;stop();};
  },[]);
  const move=i=>{stop();setRecording(false);tell("");go(i);};
  const reset=()=>{move(-1);setAnswers({});setModules(null);};
  const read=()=>{
    const v=window.speechSynthesis?.getVoices().find(v=>v.localService && v.lang.toLowerCase().startsWith("sl"));
    if(!v){tell("Slovenski glas na tej napravi ni nameščen.");return;}
    const u=new SpeechSynthesisUtterance(question); u.voice=v; u.lang=v.lang;
    window.speechSynthesis.cancel();window.speechSynthesis.speak(u);
  };
  const set=value=>{setAnswers(prev=>({...prev,[field]:value}));tell("");};
  const listen=()=>{
    if(!local)return;
    if(mic.current){mic.current.stop();return;}
    stop();
    try {
      const S=window["SpeechRecognition"];
      const r=new S();
      if(!("processLocally" in r))throw Error();
      r.processLocally=true;
      if(r.processLocally!==true)throw Error();
      r.lang="sl-SI"; r.continuous=false; r.interimResults=false;
      mic.current=r;
      r.onresult=event=>{
        if(mic.current!==r)return;
        const text=event.results[0][0].transcript.trim();
        if(field==="modules"){
          const keys=modulesFromSpeech(text);
          if(keys)setModules(keys);
          tell(keys ? "Prepoznano — "+text : "Izberite module spodaj.");
        }else set(field==="phone"?text.replace(/[.,]$/,""):text);
      };
      r.onerror=()=>tell("Govora ni bilo mogoče prepoznati. Odgovor lahko vpišete.");
      r.onend=()=>{if(mic.current===r){mic.current=null;setRecording(false);}};
      tell("");setRecording(true);r.start();
    }catch{mic.current=null;setRecording(false);tell("Lokalni govor ni na voljo. Uporabite tipkovnico.");}
  };
  const apply=async()=>{
    if(saving)return;
    try{
      setSaving(true);
      const patch=profileChanges(answers,initial,modules);
      if(!String(patch.name||initial.name||"").trim())throw Error("Vnesite ime podjetja.");
      if(onApply){onApply(patch);return;}
      if(!initial.id)throw Error("Podjetje ni izbrano.");
      if(Object.keys(patch).length){
        const [fresh]=await base44.entities.Business.filter({id:initial.id});
        if(!fresh||Object.keys(patch).some(k=>JSON.stringify(fresh[k]??null)!==JSON.stringify(initial[k]??null)))throw Error("Medtem so se nastavitve spremenile. Preglejte sveže podatke.");
        await base44.entities.Business.update(initial.id,patch);
        await qc.invalidateQueries({queryKey:["business"]});
      }
      reset();tell("Profil je pregledan. Preverite še povezave in module spodaj.");
    }catch(e){tell(e.message||"Shranjevanje ni uspelo.");}finally{setSaving(false);}
  };
  if(step<0)return <section className="rounded-2xl border border-primary/20 bg-accent/40 p-5">
    <div className="flex items-center gap-4 flex-wrap">
      <div className="flex items-center justify-center bg-primary text-white rounded-xl h-11 w-11"><AudioLines size={23}/></div>
      <div className="flex-1 min-w-[180px]"><h2 className="!text-lg">Nastavitev s pogovorom</h2>
      <p className="text-sm text-muted-foreground mt-1">Odgovorite na osem vprašanj in preglejte predlog profila ter modulov. {local ? "Na voljo je tudi lokalni glasovni vnos." : "Odgovore lahko vpišete."}</p></div>
      <button type="button" className={primary} onClick={()=>move(0)}>Začni pogovor <ArrowRight size={16}/></button>
    </div>{note&&<p role="status" className="mt-3 text-sm">{note}</p>}
  </section>;
  return <section className="rounded-2xl border bg-card p-5 sm:p-6 space-y-4">
    <div className="flex items-center justify-between"><span className="text-sm font-medium text-primary">{review?"Pregled predloga":"Nastavitev podjetja · "+(step+1)+" / "+questions.length}</span><button aria-label="Zapri brez shranjevanja" type="button" disabled={saving} onClick={reset}><X size={20}/></button></div>
    <div className="bg-muted h-1.5 rounded-full"><div className="bg-primary rounded-full h-full" style={{width:Math.min(100,(step+1)*100/questions.length)+"%"}}/></div>
    {review ? <>
      <h2 className="!text-xl">Je vse pravilno?</h2>
      <p className="text-sm text-muted-foreground">Kliknite vrstico za popravek. Prazni odgovori ohranijo dosedanje podatke. Izbira modulov ureja meni. Naročnina, gesla in dovoljenja za pošiljanje ostanejo nespremenjeni.</p>
      <div className="divide-y">{questions.map(([key,title],i)=><button type="button" key={key} disabled={saving} className="w-full text-left flex gap-2 justify-between py-3 text-sm hover:bg-muted" onClick={()=>move(i)}><span className="text-muted-foreground shrink-0">{title}</span><span className="text-right break-words min-w-0">{key==="modules"?["E-pošta",...FEATURES.filter(f=>options.includes(f.key)).map(f=>f.title)].join(", "):answers[key]?.trim()||initial[key]||"—"}</span></button>)}</div>
    </> : <>
      <h2 className="!text-xl">{question}</h2>
      {field==="modules"?<div className="flex flex-wrap gap-2">{FEATURES.map(f=><label key={f.key} className={btn}><input type="checkbox" checked={options.includes(f.key)} onChange={e=>setModules(e.target.checked?[...options,f.key]:options.filter(k=>k!==f.key))}/>{f.title}</label>)}</div>
      :<textarea key={field} aria-label={label} rows={3} className="block rounded-xl p-3 border w-full bg-background" maxLength={max} value={answers[field]??initial[field]??""} placeholder="Vaš odgovor" onChange={e=>set(e.target.value)}/>}
      <p className="text-xs text-muted-foreground">{local?"Govor se prepozna na tej napravi.":"Lokalno prepoznavanje slovenščine ni na voljo. Uporabite tipkovnico."} Vnesite samo javne podatke podjetja. Ne vnašajte gesel ali podatkov strank.</p>
      <div className="flex flex-wrap gap-2">
      {local&&<button type="button" className={btn} onClick={listen}>{recording?<><Square size={16}/> Ustavi</>:<><Mic size={16}/> Odgovori z glasom</>}</button>}
      {typeof window!=="undefined"&&window.speechSynthesis&&<button type="button" className={btn} disabled={recording} onClick={read}><Volume2 size={16}/> Poslušaj vprašanje</button>}
      </div>
    </>}
    {note&&<p role="status" className="text-sm text-amber-800">{note}</p>}
    <div className="flex flex-wrap justify-between gap-2 border-t pt-4">
      <button type="button" className={btn} disabled={saving} onClick={()=>step===0?reset():move(step-1)}>{step===0?"Prekliči":"Nazaj"}</button>
      <button type="button" disabled={recording||saving} className={primary} onClick={()=>review?apply():move(step+1)}>{review?(onApply?"Prenesi v obrazec":"Potrdi in shrani"):step===questions.length-1?"Preglej":"Naprej"}</button>
    </div>
  </section>;
}
