# Preizkus brez brskalnika (smoke)

Kopija `node_modules/.smoke` (tam ni v gitu in ob novem sandboxu izgine).
Obnovitev v Base44 sandboxu:

    cd /app && mkdir -p node_modules/.smoke && cp tools/smoke/* node_modules/.smoke/ && npm i jsdom@24 --no-save

- `node node_modules/.smoke/ssr.mjs` — SSR izris strani z lažnimi podatki (data.json)
- `node node_modules/.smoke/dom.mjs <Stran> <data|empty|many> "<gumb>#n" ...` — jsdom, pravi kliki
- `view.html` + `view.js` — prava aplikacija z lažnimi podatki na predoglednem strežniku (zdaj zahteva Base44 prijavo)
- `fake-fn.js`, `fake-client.js`, `fake-biz.js` — nadomestki za @/functions, base44Client, useBusiness
