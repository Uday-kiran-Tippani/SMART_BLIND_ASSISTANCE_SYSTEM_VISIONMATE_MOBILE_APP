// // import * as Linking from 'expo-linking';

// // export const openGoogleMaps = (destination: string) => {
// //   const url = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}&travelmode=walking`;
// //   Linking.openURL(url);
// // };

// import * as Linking from 'expo-linking';
// import * as Location from 'expo-location';

// export const openGoogleMaps = async (destination: string) => {
//   try {
//     const { status } = await Location.requestForegroundPermissionsAsync();
//     if (status !== 'granted') {
//       console.log('Location permission denied');
//       return;
//     }

//     const location = await Location.getCurrentPositionAsync({});
//     const { latitude, longitude } = location.coords;

//     const url = `https://www.google.com/maps/dir/?api=1&origin=${latitude},${longitude}&destination=${encodeURIComponent(destination)}&travelmode=walking`;

//     Linking.openURL(url);
//   } catch (error) {
//     console.log(error);
//   }
// };

import * as Linking from 'expo-linking';
import * as Location from 'expo-location';
import { Platform } from 'react-native';

export const openGoogleMaps = async (destination: string) => {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      console.log('Location permission denied');
      return;
    }

    if (Platform.OS === 'android') {
      const url = `google.navigation:q=${encodeURIComponent(destination)}&mode=w`;
      Linking.openURL(url);
    } else {
      const location = await Location.getCurrentPositionAsync({});
      const { latitude, longitude } = location.coords;

      const url = `https://www.google.com/maps/dir/?api=1&origin=${latitude},${longitude}&destination=${encodeURIComponent(destination)}&travelmode=walking`;

      Linking.openURL(url);
    }

  } catch (error) {
    console.log(error);
  }
};