import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.lapservice.app',
  appName: 'LapService',
  webDir: 'dist',
  android: {
    allowMixedContent: true,
    backgroundColor: '#ffffff',
    // Enable edge-to-edge so safe-area-inset-top works correctly
    captureInput: true,
  },
  server: {
    androidScheme: 'https',
    cleartext: true,
  },
  plugins: {
    EdgeToEdge: {
      backgroundColor: '#ffffff',
    },
  },
};

export default config;
