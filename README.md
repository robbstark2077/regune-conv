# regune.org converter
Локальный конвертер (Vite + React + TS). Без бэкенда: `npm i && npm run build` → `dist/`.
## Cloudflare Pages
Build command: `npm run build` · Output directory: `dist` · Node 20+ (переменная `NODE_VERSION=20`).
`public/_headers` (кэш + CSP) и `public/_redirects` (SPA fallback) копируются в `dist/` автоматически.
Домен: Pages → Custom domains → regune.org.

## Что внутри
- **HEIC/HEIF → PNG/JPG/WebP/AVIF/PDF.** Сначала родной декодер браузера (Safari), иначе `libheif-js` (чистый JS, без WebAssembly — CSP не ослаблен). Грузится только при HEIC.
- **Вкладка «Метаданные» → JPEG:** правка автора, даты, описания и удаление только GPS без перекодирования пикселей (`src/engines/jpegmeta.ts`). GPS убирается и из EXIF, и из XMP.
- Иконки вкладки: `index.html` + `public/favicon.*`, `apple-touch-icon.png`, `site.webmanifest`.
- Лицензия `libheif-js` — LGPL-3.0; исходники проекта открыты на GitHub.
