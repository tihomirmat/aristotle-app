// DOM preizkus v jsdom: izriše stran, klikne gumbe in izpiše besedilo (brez brskalnika).
// node node_modules/.smoke/dom.mjs <stran> <scenarij> "<gumb1>" "<gumb2>" ...
import { JSDOM } from "jsdom";
import fs from "node:fs";
import path from "node:path";
const dom = new JSDOM("<!doctype html><html><body><div id=root></div></body></html>", { url: "http://localhost/", pretendToBeVisual: true });
const g = globalThis;
for (const k of ["window", "document", "navigator", "HTMLElement", "Node", "Element", "MutationObserver", "getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame", "DocumentFragment", "Text", "Range", "Selection", "KeyboardEvent", "MouseEvent", "Event", "CustomEvent", "HTMLInputElement", "localStorage", "location", "history", "NodeFilter", "HTMLSelectElement", "HTMLButtonElement", "FocusEvent", "PointerEvent", "InputEvent", "HTMLTextAreaElement", "File", "Blob", "FileReader", "DOMParser", "XMLSerializer", "HTMLAnchorElement", "HTMLImageElement", "ClipboardEvent", "DataTransfer", "NodeList", "HTMLCollection"]) {
  try { g[k] = dom.window[k]; } catch { try { Object.defineProperty(g, k, { value: dom.window[k], configurable: true }); } catch { /* */ } }
}
g.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
g.matchMedia = dom.window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
dom.window.HTMLElement.prototype.scrollIntoView = () => {};
g.IS_REACT_ACT_ENVIRONMENT = true;

const { createServer } = await import("vite");
const react = (await import("@vitejs/plugin-react")).default;
const server = await createServer({
  root: "/app", configFile: false, logLevel: "error", appType: "custom", server: { middlewareMode: true, hmr: false },
  plugins: [react()],
  resolve: { alias: [{ find: /^@\/functions\/.*$/, replacement: "/app/node_modules/.smoke/fake-fn.js" }, { find: /^@\/api\/base44Client$/, replacement: "/app/node_modules/.smoke/fake-client.js" }, { find: /^@\/lib\/business-context$/, replacement: "/app/node_modules/.smoke/fake-biz.js" }, { find: /^@\//, replacement: "/app/src/" }] },
});
const React = (await import("react")).default;
const { createRoot } = await import("react-dom/client");
const { act } = await import("react");
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query");
const { MemoryRouter, Routes, Route } = await import("react-router-dom");
const data = JSON.parse(fs.readFileSync("/app/node_modules/.smoke/data.json", "utf8"));
const [page = "Kampanje", scen = "data", ...clicks] = process.argv.slice(2);
const __b = () => (scen === "empty" ? data.EMPTY : data.FULL);
globalThis.__biz = { business: scen === "empty" ? data.EMPTY : data.FULL, user: data.user, isLoading: false };
if (scen === "many") {
  const st = ["new", "contacted", "replied", "booked", "converted", "lost"]; const src = ["email", "form", "chatbot", "import", "manual", "campaign"];
  data.D.leads = Array.from({ length: 320 }, (_, i) => ({ id: "m" + i, business_id: "b1", name: `Stranka ${String(i).padStart(3, "0")}`, email: `s${i}@firma${i % 40}.si`, status: st[i % 6], source: src[i % 6], value: i % 5 === 0 ? 500 + i * 10 : 0, created_date: new Date(Date.now() - i * 86400000 * 0.7).toISOString(), last_contacted_at: i % 3 === 0 ? new Date(Date.now() - i * 3600000 * 9).toISOString() : null, consent_email: true, service_requested: i % 4 === 0 ? "Prenova kuhinje" : "", tags: [...(i % 7 === 0 ? ["VIP"] : []), ...(i % 10 === 0 ? ["sejem 2026"] : [])] }));
  data.FULL.customer_views = [{ name: "Termini VIP", stage: "booked", tag: "VIP" }];
  data.D["drafts-all"] = [{ id: "dm1", business_id: "b1", lead_id: "m3", status: "pending", pillar: "web_form_lead", subject: "x", body: "y", created_date: new Date().toISOString() }];
  data.D.tasks = [{ id: "tm1", business_id: "b1", lead_id: "m5", status: "open", title: "Pokliči" }];
}
const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
for (const [k, v] of Object.entries(data.D)) qc.setQueryData([k, "b1"], scen === "empty" ? [] : v);
if (process.env.EXTRA) for (const [k, v] of JSON.parse(fs.readFileSync(process.env.EXTRA, "utf8"))) qc.setQueryData(k, v);
if (!data.D.companies) qc.setQueryData(["companies", "b1"], []);
const C = (await server.ssrLoadModule(`/src/pages/${page}.jsx`)).default;
const errors = [];
const origErr = console.error; console.error = (...a) => { const m = a.map(String).join(" "); if (!/act\(|findDOMNode|defaultProps/.test(m)) errors.push(m.slice(0, 300)); };
const root = createRoot(document.getElementById("root"));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await act(async () => { root.render(React.createElement(QueryClientProvider, { client: qc }, (process.env.ROUTE ? React.createElement(MemoryRouter, { initialEntries: [process.env.URL] }, React.createElement(Routes, null, React.createElement(Route, { path: process.env.ROUTE, element: React.createElement(C) }))) : React.createElement(MemoryRouter, null, React.createElement(C))))); });
await act(async () => { await wait(300); });
const text = () => document.body.textContent.replace(/\s+/g, " ");
for (const label of clicks) {
  const [lab, nth] = label.split("#"); const btn = [...document.querySelectorAll("button")].filter((b) => b.textContent.replace(/\s+/g, " ").trim().includes(lab))[Number(nth || 1) - 1];
  if (!btn) { console.log(`!! gumb »${label}« ni najden`); continue; }
  await act(async () => { for (const t of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) btn.dispatchEvent(new dom.window.MouseEvent(t, { bubbles: true, button: 0 })); await wait(1500); });
  console.log(`>> klik »${label}«`);
}
await act(async () => { await wait(1500); });
console.log("BESEDILO:", text().slice(0, 7000));
console.log("QUILL urejevalnikov:", document.querySelectorAll(".ql-editor").length, "| orodne vrstice:", document.querySelectorAll(".ql-toolbar").length, "| select:", document.querySelectorAll("select").length);
console.log("NAPAKE:", errors.length ? errors.join("\n") : "brez");
console.error = origErr;
await server.close();
process.exit(0);
