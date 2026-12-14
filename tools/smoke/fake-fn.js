export default async () => ({}); export const connectMailbox = async () => ({}); export const importContacts = async () => ({}); export const sendMonthlyInvoicePackage = async () => ({}); export const syncInbox = async () => ({});
const _d = (n, h) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(h, 0, 0, 0); return d.toISOString(); };
export const assistantContext = async (b) => (b?.action === "calendar" ? { data: { success: true, connected: true, events: [
  { id: "g1", title: "Sestanek z banko", start: _d(0, 10), end: _d(0, 11), all_day: false, location: "Ljubljana", link: "https://calendar.google.com" },
  { id: "g2", title: "Ogled objekta", start: _d(2, 14), end: _d(2, 15), all_day: false },
  { id: "g3", title: "Dopust", start: _d(5, 0).slice(0, 10), end: _d(6, 0).slice(0, 10), all_day: true },
] } } : { data: { reply: "ok" } });
export const dailyDigest = async () => ({ data: {} });
export const voice = async () => ({ data: { enabled: false } });
export const generateDraft = async () => ({ data: { success: true, draft: { id: "rr1" } } });
export const dataExport = async () => ({ data: { success: true, url: "about:blank" } });
