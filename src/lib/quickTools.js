import QRCode from "qrcode";
import { validReviewLink } from "../../base44/shared/reviewRules.js";

function hundredths(value, max) {
  const match = /^(\d{1,7})(?:[,.](\d{1,2}))?$/.exec(String(value).trim());
  if (!match) return null;
  const n = Number(match[1]) * 100 + Number((match[2] || "").padEnd(2, "0"));
  return n <= max * 100 ? n : null;
}

// Integer cents, rounded once per line. Bounds keep all products safe.
export function estimate(rows, discount) {
  const rate = hundredths(discount, 100);
  if (!rows.length || rows.length > 20 || rate === null) return null;
  const lines = [];
  let subtotal = 0;
  for (const row of rows) {
    const qty = hundredths(row.qty, 1000);
    const price = hundredths(row.price, 100000);
    if (!qty || price === null || !row.name?.trim()) return null;
    const amount = Math.round(qty * price / 100);
    lines.push({ name: row.name.trim(), qty, price, amount });
    subtotal += amount;
  }
  const saving = Math.round(subtotal * rate / 10000);
  return { lines, subtotal, saving, rate, total: subtotal - saving };
}

export function reviewCode(url) {
  if (!validReviewLink(url)) return null;
  try {
    const { size, data } = QRCode.create(url, { errorCorrectionLevel: "M" }).modules;
    const path = [];
    for (let i = 0; i < data.length; i++) {
      if (data[i]) path.push("M" + (4 + i % size) + " " + (4 + Math.floor(i / size)) + "h1v1h-1z");
    }
    return { side: size + 8, path: path.join("") };
  } catch { return null; }
}
