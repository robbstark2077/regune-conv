import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
// Тяжёлые библиотеки подключаются через import() в src/engines/* — Vite сам режет их на отдельные чанки.
export default defineConfig({
  plugins: [react()],
  // assetsInlineLimit: 0 — иначе мелкие шрифты вшиваются как data:-URI, а CSP (font-src 'self') их блокирует
  build: { target: 'es2022', outDir: 'dist', sourcemap: false, chunkSizeWarningLimit: 4000, assetsInlineLimit: 0 },
})
