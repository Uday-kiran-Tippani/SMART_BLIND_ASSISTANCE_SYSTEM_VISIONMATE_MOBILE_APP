import { Audio } from 'expo-av';
import * as SpeechRecognition from 'expo-speech-recognition';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, AppStateStatus, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { getCurrentLocation } from '../services/locationService';
import { openGoogleMaps } from '../services/navigationService';
import { speak as nativeSpeak } from '../services/speechService';

// NLP and services
import { openApp } from '../services/appLauncher';
import { getBatteryStatus } from '../services/batteryService';
import { makeCall } from '../services/callService';
import { shareLocation } from '../services/locationShare';
import { playMusic } from '../services/musicService';
import { webSearch } from '../services/websearch';
import { sendWhatsAppMessage } from '../services/whatsappService';
import { parseCommand } from '../utils/nlp';


import { useFocusEffect, useRouter } from 'expo-router';

export default function HomeScreen() {
  // Speech recognition state
  const [isListening, setIsListening] = useState(false);
  const [isSpeechAvailable, setIsSpeechAvailable] = useState(true);
  const [lastSpeechTime, setLastSpeechTime] = useState(Date.now());
  const [isFocused, setIsFocused] = useState(true);
  const isSpeakingRef = useRef(false);
  const isListeningRef = useRef(false);
  const retryTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const router = useRouter();
  const [isNavigating, setIsNavigating] = useState(false);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextAppState: AppStateStatus) => {
      if (nextAppState === 'active' && isNavigating) {
        // User returned from Maps – open obstacle detector
        setIsNavigating(false);
        router.push('/obstacle-detector');
      }
    });
    return () => subscription.remove();
  }, [isNavigating]);


  // Conversation context (for follow‑up questions)
  const [context, setContext] = useState<{ intent: string; entities: any } | null>(null);

  // ---------- Speech module detection (unchanged) ----------
  const getSpeechModule = () => {
    if (ExpoSpeechRecognitionModule) {
      // @ts-ignore
      if (typeof ExpoSpeechRecognitionModule.start === 'function') return ExpoSpeechRecognitionModule;
      // @ts-ignore
      if (typeof ExpoSpeechRecognitionModule.startAsync === 'function') return ExpoSpeechRecognitionModule;
    }
    // @ts-ignore
    if (typeof SpeechRecognition.start === 'function' || typeof SpeechRecognition.startAsync === 'function') {
      return SpeechRecognition;
    }
    return null;
  };

  const getMethods = (module: any) => {
    if (!module) return null;
    return {
      // @ts-ignore
      requestPermissions: module.requestPermissionsAsync || module.requestPermissions,
      // @ts-ignore
      start: module.startAsync || module.start,
      // @ts-ignore
      stop: module.stopAsync || module.stop,
    };
  };

  const speechModule = getSpeechModule();
  const methods = speechModule ? getMethods(speechModule) : null;

  // ---------- Speech event handlers ----------
  useSpeechRecognitionEvent("result", (event) => {
    if (!isFocused) return;
    let transcript = event.results[0]?.transcript?.toLowerCase() || "";
    if (transcript) {
      setLastSpeechTime(Date.now());
      console.log("User said:", transcript);
      handleCommand(transcript);
    }
  });

  useSpeechRecognitionEvent("error", (event) => {
    if (!isFocused) return;

    if (event.error !== "no-speech") {
      console.log("Speech error:", event.error, event.message);
    }

    setIsListening(false);
    isListeningRef.current = false;
    if (!isSpeakingRef.current) {
      const delay = event.error === "no-speech" ? 500 : 3000;
      if (retryTimeoutRef.current) clearTimeout(retryTimeoutRef.current);
      retryTimeoutRef.current = setTimeout(() => { if (isFocused && !isSpeakingRef.current) startListening() }, delay);
    }
  });

  useSpeechRecognitionEvent("end", () => {
    setIsListening(false);
    isListeningRef.current = false;
    if (!isSpeakingRef.current) {
      if (retryTimeoutRef.current) clearTimeout(retryTimeoutRef.current);
      retryTimeoutRef.current = setTimeout(() => { if (isFocused && !isSpeakingRef.current) startListening() }, 500);
    }
  });

  // ---------- 10-Minute Passive Interactive Mode ----------
  useEffect(() => {
    const TEN_MINUTES = 10 * 60 * 1000;
    const interval = setInterval(() => {
      if (isFocused && Date.now() - lastSpeechTime > TEN_MINUTES) {
        speak("Hey, I'm here to help you. Is there anything I need to do for you?");
        setLastSpeechTime(Date.now()); // Reset to avoid looping
      }
    }, 60000); // Check every minute
    return () => clearInterval(interval);
  }, [isFocused, lastSpeechTime]);

  // ---------- Initialisation ----------
  useEffect(() => {
    initSpeech();
    return () => {
      stopListening();
    };
  }, []);

  const initSpeech = async () => {
    try {
      if (!methods) throw new Error("No speech recognition module found");

      let granted = false;
      try {
        // @ts-ignore
        const permResult = await methods.requestPermissions();
        granted = permResult.granted;
      } catch (e) {
        console.log("Permission request via speech module failed, trying expo-av", e);
      }

      if (!granted) {
        const { granted: audioGranted } = await Audio.requestPermissionsAsync();
        if (!audioGranted) {
          speak("Microphone permission is required for voice commands.");
          setIsSpeechAvailable(false);
          return;
        }
      }

      await startListening();

      const hour = new Date().getHours();
      let greeting = "Good evening";
      if (hour >= 5 && hour < 12) greeting = "Good morning";
      else if (hour >= 12 && hour < 16) greeting = "Good afternoon";

      speak(`${greeting}! Welcome to VisionMate, the smart blind assistance system. Vision Mate is now active.`);

    } catch (error) {
      console.log("Speech init error:", error);
      speak("Failed to initialize voice recognition.");
      setIsSpeechAvailable(false);
    }
  };

  const startListening = async () => {
    if (isListeningRef.current || !methods) return;
    try {
      isListeningRef.current = true;
      setIsListening(true);
      // @ts-ignore
      await methods.start({
        language: "en-US",
        continuous: true,
        interimResults: false,
        androidIntentOptions: {
            EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: 600000,
            EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS: 600000,
            EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS: 600000
        }
      });
    } catch (error) {
      console.log("Start error:", error);
      isListeningRef.current = false;
      setIsListening(false);
    }
  };

  const stopListening = async () => {
    if (!isListeningRef.current || !methods) return;
    try {
      // @ts-ignore
      await methods.stop();
    } catch (error) {
      console.log("Stop error:", error);
    } finally {
      isListeningRef.current = false;
      setIsListening(false);
    }
  };

  // Safe Audio Synchronization Wrapper
  const speak = async (text: string) => {
    const wasSpeaking = isSpeakingRef.current;
    isSpeakingRef.current = true;

    // Forcibly kill mic so Android doesn't crash from dual-audio contention
    if (isListeningRef.current) {
      await stopListening();
    }

    await nativeSpeak(text);

    if (!wasSpeaking) {
      isSpeakingRef.current = false;
      // Safely turn mic back on if component still mounted and focused
      if (isFocused) {
        startListening();
      }
    }
  };

  // ---------- Core command processing with context ----------
  const handleCommand = async (command: string) => {
    console.log('Processing command:', command);
    const wasSpeaking = isSpeakingRef.current;
    isSpeakingRef.current = true;
    if (isListeningRef.current) await stopListening();

    try {
      const { intent, entities } = parseCommand(command);

      // If we are waiting for a follow‑up (context exists) and the new command has no clear intent,
      // treat it as the missing entity.
      if (context) {
        if (intent === 'UNKNOWN' || intent === 'SEARCH') {
          const queryText = entities.query || command;
          let mergedEntities = { ...context.entities };

          if (context.intent === 'CALL') {
            mergedEntities.contact = queryText;
          } else if (context.intent === 'WHATSAPP') {
            if (!mergedEntities.contact) mergedEntities.contact = queryText;
            else if (!mergedEntities.message) mergedEntities.message = queryText;
          } else if (context.intent === 'NAVIGATE') {
            mergedEntities.destination = queryText;
          } else if (context.intent === 'OPEN_APP') {
            mergedEntities.app = queryText;
          } else if (context.intent === 'PLAY_MUSIC') {
            mergedEntities.song = queryText;
          } else if (context.intent === 'SHARE_LOCATION') {
            mergedEntities.contact = queryText;
          }

          setContext(null);
          await executeIntent(context.intent, mergedEntities);
          return;
        } else {
          // A new intent cancels the previous context
          setContext(null);
        }
      }

      // Normal execution
      await executeIntent(intent, entities);
    } finally {
      if (!wasSpeaking) {
        isSpeakingRef.current = false;
        if (isFocused) {
          startListening();
        }
      }
    }
  };

  const executeIntent = async (intent: string, entities: any) => {
    switch (intent) {
      case 'CALL':
        if (entities.contact) {
          await makeCall(entities.contact);
        } else {
          setContext({ intent: 'CALL', entities: {} });
          speak('Who would you like to call?');
        }
        break;

      case 'WHATSAPP':
        if (entities.contact && entities.message) {
          await sendWhatsAppMessage(entities.contact, entities.message);
        } else if (entities.contact) {
          setContext({ intent: 'WHATSAPP', entities: { contact: entities.contact } });
          speak('What message would you like to send?');
        } else {
          setContext({ intent: 'WHATSAPP', entities: {} });
          speak('Who should I send the message to?');
        }
        break;

      case 'NAVIGATE':
        if (entities.destination) {
          navigation(entities.destination);
        } else {
          setContext({ intent: 'NAVIGATE', entities: {} });
          speak('Where would you like to go?');
        }
        break;

      case 'PLAY_MUSIC':
        if (entities.song) {
          playMusic(entities.song);
        } else {
          setContext({ intent: 'PLAY_MUSIC', entities: {} });
          speak('What song would you like to play?');
        }
        break;

      case 'OPEN_APP':
        if (entities.app) {
          openApp(entities.app);
        } else {
          setContext({ intent: 'OPEN_APP', entities: {} });
          speak('Which app would you like to open?');
        }
        break;

      case 'SEARCH':
        if (entities.query) {
          await webSearch(entities.query);
        } else {
          await webSearch(entities.query || '');
        }
        await speak("Is there anything else I need to do?");
        break;

      case 'TIME':
        await tellTime();
        await speak("Is there anything else I need to do?");
        break;

      case 'DATE':
        await tellDate();
        await speak("Is there anything else I need to do?");
        break;

      case 'LOCATION':
        await tellLocation();
        await speak("Is there anything else I need to do?");
        break;

      case 'BATTERY':
        await getBatteryStatus();
        await speak("Is there anything else I need to do?");
        break;

      case 'SHARE_LOCATION':
        if (entities.contact) {
          await shareLocation(entities.contact);
        } else {
          setContext({ intent: 'SHARE_LOCATION', entities: {} });
          speak('Who would you like to share your location with?');
        }
        break;

      case 'OBSTACLE_DETECTION':
        router.push('/obstacle-detector');
        break;

      default:
        // Prevent infinite search loop on ambient noise
        const fallbackQuery = (entities.query || '').toLowerCase();
        if (fallbackQuery.includes('search') || fallbackQuery.includes('google') || fallbackQuery.includes('look up')) {
          webSearch(fallbackQuery);
        } else {
          speak("I didn't quite catch that. Can you repeat?");
        }
    }
  };

  // ---------- Helper functions (time, date, location, navigation) ----------
  const tellTime = async () => {
    const now = new Date();
    await speak(`The time is ${now.toLocaleTimeString()}`);
  };

  const tellDate = async () => {
    const now = new Date();
    await speak(`Today is ${now.toDateString()}`);
  };

  const tellLocation = async () => {
    const location = await getCurrentLocation();
    if (!location) {
      await speak("Location permission denied or location not available.");
      return;
    }
    let message = "You are currently at ";
    const parts = [];
    if (location.street) parts.push(location.street);
    if (location.city) parts.push(location.city);
    if (location.district) parts.push(location.district + " district");
    if (location.state) parts.push(location.state);
    if (location.country) parts.push(location.country);
    if (parts.length === 0) {
      message = "Your current location could not be determined precisely.";
    } else {
      message += parts.join(", ");
    }
    await speak(message);
  };

  const navigation = (destination: string) => {
    setIsNavigating(true);  // set flag before opening Maps
    speak(`Opening Google Maps for ${destination} navigation.`);
    openGoogleMaps(destination);
  };

  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      if (!isListeningRef.current) {
        startListening();
      }
      return () => {
        setIsFocused(false);
        if (methods && typeof methods.stop === 'function') {
          try {
            const result = methods.stop();
            if (result && typeof result.catch === 'function') {
              result.catch(() => { });
            }
          } catch (e) { }
        }
      };
    }, [methods]) // Depend only on methods to avoid re-triggering on state changes
  );

  // ---------- UI ----------
  if (!isSpeechAvailable) {
    return (
      <View style={styles.container}>
        <Text style={styles.title}>VisionMate - Blind Assistant</Text>
        <Text style={styles.warningText}>
          Voice recognition is not available. Please check microphone permissions.
        </Text>
        <TouchableOpacity style={styles.button} onPress={tellTime}>
          <Text>Tell Time</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.button} onPress={tellDate}>
          <Text>Tell Date</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.button} onPress={tellLocation}>
          <Text>Current Location</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>VisionMate - Blind Assistant</Text>
      <Text style={styles.statusText}>
        {isListening ? "Listening for commands..." : "Voice recognition is starting..."}
      </Text>

      <TouchableOpacity style={styles.button} onPress={tellTime}>
        <Text>Tell Time</Text>
      </TouchableOpacity>
      <TouchableOpacity style={styles.button} onPress={tellDate}>
        <Text>Tell Date</Text>
      </TouchableOpacity>
      <TouchableOpacity style={styles.button} onPress={tellLocation}>
        <Text>Current Location</Text>
      </TouchableOpacity>
      <TouchableOpacity style={styles.button} onPress={() => navigation("bus stop")}>
        <Text>Navigate to Bus Stop</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#000',
    padding: 20,
  },
  title: {
    color: '#fff',
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 20,
    textAlign: 'center',
  },
  statusText: {
    color: '#0f0',
    fontSize: 16,
    marginBottom: 30,
    fontStyle: 'italic',
  },
  warningText: {
    color: '#ff0',
    fontSize: 16,
    marginBottom: 30,
    textAlign: 'center',
  },
  button: {
    backgroundColor: '#fff',
    padding: 15,
    margin: 8,
    borderRadius: 8,
    width: 220,
    alignItems: 'center',
  },
});