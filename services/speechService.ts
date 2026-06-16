import * as Speech from 'expo-speech';

type SpeakCallback = () => Promise<void> | void;
let onStartCallback: SpeakCallback | null = null;
let onEndCallback: SpeakCallback | null = null;

export const setSpeechCallbacks = (onStart: SpeakCallback, onEnd: SpeakCallback) => {
  onStartCallback = onStart;
  onEndCallback = onEnd;
};

export const speak = async (text: string): Promise<void> => {
  if (onStartCallback) {
    try {
      await onStartCallback();
    } catch (e) {
      console.warn('Error in onStartCallback:', e);
    }
  }

  await new Promise<void>((resolve) => {
    Speech.speak(text, {
      rate: 0.9,
      pitch: 1.0,
      language: 'en-IN',
      onDone: () => resolve(),
      onError: () => resolve(),
    });
  });

  if (onEndCallback) {
    try {
      await onEndCallback();
    } catch (e) {
      console.warn('Error in onEndCallback:', e);
    }
  }
};