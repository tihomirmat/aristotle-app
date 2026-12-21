// SSR dimni test: izriše strani z lažnimi podatki (brez brskalnika). node node_modules/.smoke/ssr.mjs
import { createServer } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import fs from "node:fs";
const root = "/app";
fs.mkdirSync("/app/node_modules/.smoke", { recursive: true });
fs.copyFileSync("/app/tools/smoke/data.json", "/app/node_modules/.smoke/data.json");
fs.writeFileSync("/app/node_modules/.smoke/fake-client.js", `const ent = new Proxy({}, { get: () => ({ filter: async () => [], list: async () => [], update: async () => ({}), create: async () => ({}), delete: async () => ({}) }) });
export const base44 = { entities: ent, auth: { me: async () => ({}) }, integrations: { Core: { UploadFile: async () => ({}) } }, functions: { invoke: async () => ({}) } };`);
fs.writeFileSync("/app/node_modules/.smoke/fake-fn.js", `export default async () => ({}); export const connectMailbox = async () => ({}); export const importContacts = async () => ({}); export const sendMonthlyInvoicePackage = async () => ({}); export const syncInbox = async () => ({});`);
fs.writeFileSync("/app/node_modules/.smoke/fake-biz.js", `import React from "react"; export const useBusiness = () => globalThis.__biz; export const BusinessProvider = ({ children }) => children;`);
const server = await createServer({
  root, configFile: false, logLevel: "error", appType: "custom", server: { middlewareMode: true, hmr: false },
  plugins: [react(), { name: "fakes", enforce: "pre", resolveId(id) {
    if (id === "@/api/base44Client") return "/app/node_modules/.smoke/fake-client.js";
    if (id.startsWith("@/functions/")) return "/app/node_modules/.smoke/fake-fn.js";
    if (id === "@/lib/business-context") return "/app/node_modules/.smoke/fake-biz.js";
    return null; } }],
  resolve: { alias: [{ find: /^@\/functions\/.*$/, replacement: "/app/node_modules/.smoke/fake-fn.js" }, { find: /^@\/api\/base44Client$/, replacement: "/app/node_modules/.smoke/fake-client.js" }, { find: /^@\/lib\/business-context$/, replacement: "/app/node_modules/.smoke/fake-biz.js" }, { find: /^@\//, replacement: "/app/src/" }] },
});
const React = (await import("react")).default;
const { renderToString } = await import("react-dom/server");
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query");
const { MemoryRouter } = await import("react-router-dom");
await import("sonner"); await import("lucide-react");
const store = {}; globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
globalThis.window = globalThis; globalThis.window.location = new URL("http://localhost/"); globalThis.window.history = { replaceState() {} }; globalThis.document = { title: "", querySelector: () => null, createElement: () => ({ style: {}, setAttribute() {}, appendChild() {} }), createTextNode: () => ({}), getElementsByTagName: () => [{ appendChild() {} }], head: { appendChild() {} }, addEventListener() {}, removeEventListener() {} }; globalThis.addEventListener = () => {}; globalThis.removeEventListener = () => {};

const data = JSON.parse(fs.readFileSync("/app/node_modules/.smoke/data.json", "utf8"));
const h = React.createElement;
let fail = 0;
for (const [page, file] of [["/zacetek","Zacetek"],["/kampanje","Kampanje"],["/racuni","Racuni"],["/nastavitve","Nastavitve"],["/nastavitve?tab=podatki","Nastavitve"],["/stranke","Stranke"],["/opravila","Opravila"],["/ponudbe","Ponudbe"],["/ponudbe?tab=analize","Ponudbe"],["/ponudbenova","PonudbeNova"],["/ponudbeskener","PonudbeSkener"],["/ponudbenastavitve","PonudbeNastavitve"],["/asistent","Asistent"],["/dashboard","Dashboard"],["/pomocniki","Pomocniki"],["/klepet","Klepet"],["/ocene","Ocene"],["/termini","Termini"],["/stranke?tab=podjetja","Stranke"],["/strankadetail","StrankaDetail"],["/podjetjedetail","PodjetjeDetail"],["/pridobivanje","Pridobivanje"]]) {
  for (const scen of ["data", "empty"]) {
    globalThis.__biz = { business: scen === "empty" ? data.EMPTY : data.FULL, user: data.user, isLoading: false };
    const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
    for (const [k, v] of Object.entries(data.D)) qc.setQueryData([k, "b1"], scen === "empty" ? [] : v);
    try {
      const C = (await server.ssrLoadModule(`/src/pages/${file}.jsx`)).default;
      const html = renderToString(h(QueryClientProvider, { client: qc }, h(MemoryRouter, { initialEntries: [page] }, h(C))));
      if (page.endsWith("tab=podatki") && !html.includes("Mesečn") && !html.includes("kopij")) throw new Error("Missing export tab");
      if (!html.trim()) throw new Error("Empty page");
      console.log(`OK ${page} ${scen} ${html.length}b`);
    } catch (e) { fail++; console.log(`FAIL ${page} ${scen}: ${e.stack?.split("\n").slice(0, 6).join("\n")}`); }
  }
}
await server.close();
process.exit(fail ? 1 : 0);