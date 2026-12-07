import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Preact (via sa couche de compatibilité) remplace React à la compilation : même API, ~40 Ko gzip de JS en moins
// à télécharger et exécuter au premier chargement. Le code source et les types restent ceux de React.
const preactCompat = [
  { find: /^react-dom\/server$/, replacement: 'preact/compat/server' },
  { find: /^react\/jsx-(dev-)?runtime$/, replacement: 'preact/jsx-runtime' },
  { find: /^react-dom\/client$/, replacement: 'preact/compat/client' },
  { find: /^react(-dom)?$/, replacement: 'preact/compat' },
];

export default defineConfig({
  plugins: [react()],
  resolve: { alias: preactCompat },
  test: { environment: 'node' },
});
