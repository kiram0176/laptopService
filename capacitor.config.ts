import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.lapservice.app',
  appName: 'LapService',
  webDir: 'dist',
  android: {
    allowMixedContent: true,
    backgroundColor: '#ffffff',
  },
  server: {
    androidScheme: 'https',
    cleartext: true,
  },
};

export default config;
