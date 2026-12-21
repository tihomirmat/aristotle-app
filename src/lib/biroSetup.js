// Dovoljena so samo polja profila in izbira prikazanih pomočnikov.
/** @type {Array<[string, string, string, number]>} */
export const questions = [
  ["name","Ime podjetja","Kako naj se vaše podjetje predstavi strankam?",120],
  ["industry","Dejavnost","S čim se ukvarjate?",120],
  ["services","Storitve","Katere storitve ponujate? Naštejte najpomembnejše najprej.",900],
  ["hours","Delovni čas","Kdaj ste na voljo za stranke?",250],
  ["address","Lokacija","Na katerem naslovu vas stranke najdejo?",200],
  ["phone","Javni telefon","Katero telefonsko številko lahko sporočimo strankam?",30],
  ["brand_voice","Način pisanja","Kako naj pišemo strankam? Naj jih tikamo ali vikamo?",500],
  ["modules","Moduli","Katere pomočnike želite prikazati? Izberite klepet, ocene, kampanje, ponudbe ali račune.",250]
];
const matches = {reviews:/ocen|mnenj/,chat:/klepet|chat/,campaigns:/kampanj|vračanj|novic/,offers:/ponudb|predračun/,invoices:/\bračun|računovod/};
export function modulesFromSpeech(input) {
  const s = String(input).toLowerCase();
  if (/\b(ne|brez|razen|izključi|nič)\b/.test(s)) return null;
  if (/^(vse|vsi)( module| pomočnike)?[.!]?$/i.test(s.trim())) return Object.keys(matches);
  const keys = Object.keys(matches).filter(key => matches[key].test(s));
  return keys.length ? keys : null;
}
export function profileChanges(values, original, modules) {
  const patch = {};
  for (const [k,, ,limit] of questions) {
    if(k === "modules") continue;
    const value = String(values[k] || "").trim();
    if (!value || value === String(original[k] || "").trim()) continue;
    if (value.length > limit) throw Error("Odgovor je predolg. Skrajšajte ga in poskusite znova.");
    if (k === "phone" && !/^\+?[\d ()/-]{6,30}$/.test(value)) throw Error("Telefon vpišite s številkami.");
    if (k === "services") {
      const entries=value.split(/[\n,;]+/).map(x=>x.trim()).filter(Boolean);
      if(!entries.length) throw Error("Vnesite storitev.");
      patch.services=entries.join("\n");
      patch.main_services=entries.slice(0,3).join("\n");
    } else patch[k]=value;
  }
  if(modules) {
    const allowed = Object.keys(matches).filter(k=>modules.includes(k));
    patch.enabled_features = allowed.length ? allowed : ["inbox"];
  }
  return patch;
}
