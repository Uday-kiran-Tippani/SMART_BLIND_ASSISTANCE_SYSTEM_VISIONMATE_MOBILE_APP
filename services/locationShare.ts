import { getCurrentLocation } from './locationService';
import { Linking } from 'react-native';
import { speak } from './speechService';

export async function shareLocation(contactName: string) {
  try {
    const location = await getCurrentLocation();
    if (!location || !location.latitude || !location.longitude) {
      await speak('Unable to get your current location.');
      return;
    }

    const mapsLink = `https://www.google.com/maps?q=${location.latitude},${location.longitude}`;
    const message = `My current location: ${mapsLink}`;

    // Try to open WhatsApp with pre‑filled message
    const url = `whatsapp://send?text=${encodeURIComponent(message)}`;
    const supported = await Linking.canOpenURL(url);
    if (supported) {
      await Linking.openURL(url);
      await speak(`Opening WhatsApp to share your location. Please select ${contactName || 'a contact'}.`);
    } else {
      // Fallback to plain SMS
      const smsUrl = `sms:?body=${encodeURIComponent(message)}`;
      await Linking.openURL(smsUrl);
      await speak('WhatsApp is not installed. Opening SMS app instead.');
    }
  } catch (error) {
    console.error('Location share error:', error);
    await speak('Sorry, I could not share your location.');
  }
}