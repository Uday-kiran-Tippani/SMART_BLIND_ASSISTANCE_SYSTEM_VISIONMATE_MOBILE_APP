import * as Location from 'expo-location';

export const getCurrentLocation = async () => {
  const { status } = await Location.requestForegroundPermissionsAsync();

  if (status !== 'granted') {
    return null;
  }

  const location = await Location.getCurrentPositionAsync({});
  const { latitude, longitude } = location.coords;

  const address = await Location.reverseGeocodeAsync({
    latitude,
    longitude,
  });

  if (address.length > 0) {
    const place = address[0];

    // Build a clean, user-friendly address
    const street =
      place.street ||
      place.name ||
      null;

    const city =
      place.city ||
      place.subregion ||
      null;

    const district =
      place.district ||
      null;

    const state =
      place.region ||
      null;

    const country =
      place.country ||
      null;

    return {
      latitude,
      longitude,
      street,
      city,
      district,
      state,
      country,
    };
  }

  return null;
};