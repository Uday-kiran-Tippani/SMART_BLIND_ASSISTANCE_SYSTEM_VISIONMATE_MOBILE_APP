import * as Speech from 'expo-speech';
export const speak = (text: string): Promise<void> => {
  return new Promise((resolve) => {
    Speech.speak(text, {
      rate: 0.9,
      pitch: 1.0,
      language: 'en-IN',
      onDone: () => resolve(),
      onError: () => resolve(),
    });
  });
};