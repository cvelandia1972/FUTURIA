import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `npm run build` genera el sitio normal en dist/.
// `npm run build:single` genera un solo index.html con todo adentro (para vistas previas).
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'single' ? [viteSingleFile()] : [],
  build: {
    outDir: mode === 'single' ? 'dist-single' : 'dist',
    // En la vista previa de un solo archivo, los modelos .glb van incrustados.
    assetsInlineLimit: mode === 'single' ? 50_000_000 : 4096,
  },
}));
