# regune.org converter
Локальный конвертер (Vite + React + TS). Без бэкенда: `npm i && npm run build` → `dist/`.
## Cloudflare Pages
Build command: `npm run build` · Output directory: `dist` · Node 20+ (переменная `NODE_VERSION=20`).
`public/_headers` (кэш + CSP) и `public/_redirects` (SPA fallback) копируются в `dist/` автоматически.
Домен: Pages → Custom domains → regune.org.
