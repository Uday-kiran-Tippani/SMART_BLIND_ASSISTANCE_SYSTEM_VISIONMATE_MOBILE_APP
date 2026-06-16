// import * as IntentLauncher from 'expo-intent-launcher';
// import { speak } from './speechService';

// // Map common app names to their package names (Android)
// const appPackageMap: Record<string, string> = {
//   youtube: 'com.google.android.youtube',
//   whatsapp: 'com.whatsapp',
//   chrome: 'com.android.chrome',
//   maps: 'com.google.android.apps.maps',
//   gmail: 'com.google.android.gm',
//   settings: 'com.android.settings',
//   camera: 'com.android.camera',
//   playstore: 'com.android.vending',
//   spotify: 'com.spotify.music',
//   facebook: 'com.facebook.katana',
//   instagram: 'com.instagram.android',
//   twitter: 'com.twitter.android',
//   // Add more as needed
// };

// export async function openApp(appName: string): Promise<void> {
//   const normalized = appName.toLowerCase().trim();
//   const packageName = appPackageMap[normalized];

//   if (!packageName) {
//     speak(`Sorry, I don't know how to open ${appName}.`);
//     return;
//   }

//   try {
//     await IntentLauncher.startActivityAsync('android.intent.action.MAIN', {
//       packageName,
//     });
//   } catch (error) {
//     console.error('Open app error:', error);
//     speak(`Could not open ${appName}. It may not be installed.`);
//   }
// }
import * as IntentLauncher from 'expo-intent-launcher';
import { speak } from './speechService';
import { Linking } from 'react-native';

// Package names for common apps (Android)
const appPackageMap: Record<string, string> = {
  youtube: 'com.google.android.youtube',
  whatsapp: 'com.whatsapp',
  chrome: 'com.android.chrome',
  maps: 'com.google.android.apps.maps',
  gmail: 'com.google.android.gm',
  settings: 'com.android.settings',
  camera: 'com.android.camera',
  playstore: 'com.android.vending',
  spotify: 'com.spotify.music',
  facebook: 'com.facebook.katana',
  instagram: 'com.instagram.android',
  twitter: 'com.twitter.android',
  phone: 'com.android.dialer',
  contacts: 'com.android.contacts',
  // Add more as needed
};

export async function openApp(appName: string): Promise<void> {
  const normalized = appName.toLowerCase().trim();
  const packageName = appPackageMap[normalized];

  if (!packageName) {
    // If not in map, try opening as a URL scheme (e.g., "twitter://")
    const urlScheme = `${normalized}://`;
    const supported = await Linking.canOpenURL(urlScheme);
    if (supported) {
      await Linking.openURL(urlScheme);
      await speak(`Opening ${appName}`);
      return;
    }
    await speak(`Sorry, I don't know how to open ${appName}.`);
    return;
  }

  try {
    await IntentLauncher.startActivityAsync('android.intent.action.MAIN', {
      packageName,
      category: 'android.intent.category.LAUNCHER',
    });
    await speak(`Opening ${appName}`);
  } catch (error) {
    console.error('Open app error:', error);
    await speak(`Could not open ${appName}. It may not be installed.`);
  }
}