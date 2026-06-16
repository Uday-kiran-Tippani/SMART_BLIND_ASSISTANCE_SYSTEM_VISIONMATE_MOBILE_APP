import * as Contacts from 'expo-contacts';
import { Linking } from 'react-native';
import * as IntentLauncher from 'expo-intent-launcher';
import { speak } from './speechService';

export async function makeCall(contactName: string): Promise<void> {
  try {
    const { status } = await Contacts.requestPermissionsAsync();
    if (status !== 'granted') {
      await speak('Contacts permission is needed to make a call.');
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

    // If multiple numbers, you could ask user to choose (advanced)
    const phoneNumber = contact.phoneNumbers[0].number;
    if (!phoneNumber) return;

    // Open dialer with number pre-filled or directly call
    try {
      await IntentLauncher.startActivityAsync('android.intent.action.CALL', {
        data: `tel:${phoneNumber}`,
      });
      await speak(`Calling ${contactName}`);
    } catch(e) {
      Linking.openURL(`tel:${phoneNumber}`);
      await speak(`Opening dialer for ${contactName}`);
    }
  } catch (error) {
    console.error('Call error:', error);
    await speak('Sorry, I could not make the call.');
  }
}