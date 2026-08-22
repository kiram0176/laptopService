import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    outDir: 'dist',
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks: {
          // Split Firebase into its own chunk — lazy loaded
          'firebase-core': ['firebase/app', 'firebase/auth'],
          'firebase-db':   ['firebase/firestore'],
          // Split heavy report libs — only loaded when user opens Summary
          'reports':       ['jspdf', 'jspdf-autotable', 'xlsx'],
          // Split react
          'react-vendor':  ['react', 'react-dom'],
        },
      },
    },
  },
});
