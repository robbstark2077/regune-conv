import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
// Тяжёлые библиотеки подключаются через import() в src/engines/* — Vite сам режет их на отдельные чанки.
export default defineConfig({
  plugins: [react()],
  build: { target: 'es2022', outDir: 'dist', sourcemap: false, chunkSizeWarningLimit: 600 },
})
