import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.arrowcascade.game',
  appName: 'Arrow Cascade',
  webDir: 'dist',
  backgroundColor: '#F4F0E8',
  android: {
    allowMixedContent: false,
    backgroundColor: '#F4F0E8',
    buildOptions: {
      releaseType: 'AAB',
    },
  },
  ios: {
    contentInset: 'never',
    backgroundColor: '#F4F0E8',
    preferredContentMode: 'mobile',
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: false,
      backgroundColor: '#F4F0E8',
      androidSplashResourceName: 'splash',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
    },
    StatusBar: {
      style: 'LIGHT',
      backgroundColor: '#F4F0E8',
    },
  },
};

export default config;
