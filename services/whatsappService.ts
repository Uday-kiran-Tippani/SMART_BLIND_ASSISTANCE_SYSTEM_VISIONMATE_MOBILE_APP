import * as Contacts from 'expo-contacts';
import { Linking } from 'react-native';
import { speak } from './speechService';

export async function sendWhatsAppMessage(contactName: string, message: string): Promise<void> {
  try {
    const { status } = await Contacts.requestPermissionsAsync();
    if (status !== 'granted') {
      await speak('Contacts permission is needed to send a WhatsApp message.');
      return;
    }

    const { data } = await Contacts.getContactsAsync({
      name: contactName,
      fields: [Contacts.Fields.PhoneNumbers],
    });

    if (data.length === 0) {
      await speak(`No contact found for ${contactName}`);
      return;
    }

    const contact = data[0];
    if (!contact.phoneNumbers || contact.phoneNumbers.length === 0) {
      await speak(`${contactName} has no phone number.`);
      return;
    }

    // Use first number; remove non-digits
    const rawNumber = contact.phoneNumbers[0].number;
    if (!rawNumber) {
      await speak(`${contactName} has no valid phone number.`);
      return;
    }
    const phoneNumber = rawNumber.replace(/\D/g, '');

    const url = `whatsapp://send?phone=${phoneNumber}&text=${encodeURIComponent(message)}`;

    const supported = await Linking.canOpenURL(url);
    if (supported) {
      await Linking.openURL(url);
      await speak(`Opening WhatsApp to send message to ${contactName}`);
    } else {
      await speak('WhatsApp is not installed on your device.');
    }
  } catch (error) {
    console.error('WhatsApp error:', error);
    await speak('Sorry, could not send WhatsApp message.');
  }
}