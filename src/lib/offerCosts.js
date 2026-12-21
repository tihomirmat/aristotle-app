// Amounts in cents. Percentages and hours have two fractional digits.
export function scaled(value, limit=9999999) {
  const match = /^(\d{1,7})(?:[,.](\d{1,2}))?$/.exec(String(value ?? "").trim());
  if (!match) return null;
  const n = Number(match[1])*100 + Number((match[2] || "").padEnd(2,"0"));
  return n <= limit*100 ? n : null;
}

export function priceText(cents) {
  return (cents/100).toFixed(2).replace(".",",");
}

export function readPrice(text) {
  const s = String(text ?? "").trim().replace(/\s*(EUR|€)$/i,"").trim();
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(s)) return scaled(s.replace(/\./g,""));
  return scaled(s);
}

// The monthly method rounds labour only once, after multiplying by project hours.
export function costs(fields, sale, discount) {
  const hours = scaled(fields.hours,10000);
  const target = scaled(fields.target,99.99);
  const extras = [fields.material,fields.external,fields.other].map(v=>scaled(v));
  const monthly = fields.method==="monthly";
  const fixed = scaled(monthly ? fields.monthly : fields.hourly);
  const capacity = monthly ? scaled(fields.capacity,10000) : 100;
  if (hours===null || target===null || extras.includes(null) || fixed===null || !capacity) return null;
  const labour = Math.round(fixed * hours / capacity);
  const cost = labour + extras.reduce((a,b)=>a+b,0);
  // Cap total project size so even a 99.99% margin stays within safe integer arithmetic.
  if (cost > 999999999) return null;
  const minimum = Math.ceil(cost*10000/(10000-target));
  const base = readPrice(sale);
  const rate = scaled(discount,100);
  const valid = base!==null && rate!==null;
  const net = valid ? base - Math.round(base*rate/10000) : null;
  const gain = valid ? net-cost : null;
  const margin = net ? gain*100/net : null;
  // Never offer more discount than the target allows. Use the same cent rounding as estimate().
  let maxDiscount = null;
  if (base && base >= minimum) {
    maxDiscount = Math.min(10000, Math.floor(((base-minimum)*10000+4999)/base));
  }
  return { cost, labour, hourly: fixed*100/capacity, minimum, net, gain, margin, maxDiscount,
    meets: valid && net>0 && net>=minimum };
}

// Only the final price may enter the public offer fields.
const marker = /^Končna cena celotne ponudbe brez DDV po vseh popustih: (\d+,\d{2}) EUR\.$/m;
export function designPrice(extra) {
  return String(extra || "").match(marker)?.[1] || "";
}
export function withDesignPrice(extra, cents) {
  const line = "Končna cena celotne ponudbe brez DDV po vseh popustih: "+priceText(cents)+" EUR.";
  return marker.test(extra) ? extra.replace(marker,line) : [line,extra].filter(Boolean).join("\n");
}
