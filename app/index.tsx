import { Audio } from 'expo-av';
import * as SpeechRecognition from 'expo-speech-recognition';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, AppStateStatus, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { getCurrentLocation } from '../services/locationService';
import { openGoogleMaps } from '../services/navigationService';
import { speak, setSpeechCallbacks } from '../services/speechService';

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
  const retryTimeoutRef = useRef<any>(null);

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

  // Native ExpoSpeechRecognitionModule is imported directly

  // ---------- Speech event handlers ----------
  useSpeechRecognitionEvent("result", (event) => {
    if (!isFocused) return;
    
    // Crucial: Only handle the command when the user has finished speaking
    if (!event.isFinal) return;

    let transcript = event.results[0]?.transcript?.trim().toLowerCase() || "";
    if (transcript) {
      setLastSpeechTime(Date.now());
      console.log("User said (Finalized):", transcript);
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
    // Coordinate speaker speaking events with the microphone
    setSpeechCallbacks(
      async () => {
        isSpeakingRef.current = true;
        if (isListeningRef.current) {
          await stopListening();
        }
      },
      async () => {
        isSpeakingRef.current = false;
        if (isFocused && !isListeningRef.current) {
          await startListening();
        }
      }
    );

    initSpeech();
    return () => {
      setSpeechCallbacks(() => {}, () => {});
      stopListening();
    };
  }, []);

  const initSpeech = async () => {
    try {
      if (!ExpoSpeechRecognitionModule) throw new Error("No speech recognition module found");

      let granted = false;
      try {
        const permResult = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
        granted = permResult.granted;
      } catch (e) {
        console.log("Permission request via speech module failed, trying expo-av", e);
      }

      if (!granted) {
        const { granted: audioGranted } = await Audio.requestPermissionsAsync();
        if (!audioGranted) {
          await speak("Microphone permission is required for voice commands.");
          setIsSpeechAvailable(false);
          return;
        }
      }

      await startListening();

      const hour = new Date().getHours();
      let greeting = "Good evening";
      if (hour >= 5 && hour < 12) greeting = "Good morning";
      else if (hour >= 12 && hour < 16) greeting = "Good afternoon";

      await speak(`${greeting}! Welcome to VisionMate, the smart blind assistance system. Vision Mate is now active.`);

    } catch (error) {
      console.log("Speech init error:", error);
      await speak("Failed to initialize voice recognition.");
      setIsSpeechAvailable(false);
    }
  };

  const startListening = async () => {
    if (isListeningRef.current) return;
    try {
      isListeningRef.current = true;
      setIsListening(true);
      await ExpoSpeechRecognitionModule.start({
        lang: "en-US",
        continuous: true,
        interimResults: false,
        androidIntentOptions: {
          EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: 4000,
          EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS: 2000,
          EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS: 1500
        }
      });
    } catch (error) {
      console.log("Start error:", error);
      isListeningRef.current = false;
      setIsListening(false);
    }
  };

  const stopListening = async () => {
    if (!isListeningRef.current) return;
    try {
      await ExpoSpeechRecognitionModule.stop();
    } catch (error) {
      console.log("Stop error:", error);
    } finally {
      isListeningRef.current = false;
      setIsListening(false);
    }
  };

  // ---------- Core command processing with context ----------
  const handleCommand = async (command: string) => {
    console.log('Processing command:', command);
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
      // The microphone will be restarted by the onEndCallback of the speak() invocation.
      // However, if the command did not speak anything (e.g. OBSTACLE_DETECTION switches screens,
      // or openApp/makeCall launches an external app and we return back),
      // we need to make sure the mic starts back up if we are still focused.
      if (isFocused && !isSpeakingRef.current && !isListeningRef.current) {
        startListening();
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
          await speak('Who would you like to call?');
        }
        break;

      case 'WHATSAPP':
        if (entities.contact && entities.message) {
          await sendWhatsAppMessage(entities.contact, entities.message);
        } else if (entities.contact) {
          setContext({ intent: 'WHATSAPP', entities: { contact: entities.contact } });
          await speak('What message would you like to send?');
        } else {
          setContext({ intent: 'WHATSAPP', entities: {} });
          await speak('Who should I send the message to?');
        }
        break;

      case 'NAVIGATE':
        if (entities.destination) {
          await navigation(entities.destination);
        } else {
          setContext({ intent: 'NAVIGATE', entities: {} });
          await speak('Where would you like to go?');
        }
        break;

      case 'PLAY_MUSIC':
        if (entities.song) {
          await playMusic(entities.song);
        } else {
          setContext({ intent: 'PLAY_MUSIC', entities: {} });
          await speak('What song would you like to play?');
        }
        break;

      case 'OPEN_APP':
        if (entities.app) {
          await openApp(entities.app);
        } else {
          setContext({ intent: 'OPEN_APP', entities: {} });
          await speak('Which app would you like to open?');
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
          await speak('Who would you like to share your location with?');
        }
        break;

      case 'OBSTACLE_DETECTION':
        router.push('/obstacle-detector');
        break;

      default:
        // Prevent infinite search loop on ambient noise
        const fallbackQuery = (entities.query || '').toLowerCase();
        if (fallbackQuery.includes('search') || fallbackQuery.includes('google') || fallbackQuery.includes('look up')) {
          await webSearch(fallbackQuery);
        } else {
          await speak("I didn't quite catch that. Can you repeat?");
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

  const navigation = async (destination: string) => {
    setIsNavigating(true);  // set flag before opening Maps
    await speak(`Opening Google Maps for ${destination} navigation.`);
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
        try {
          ExpoSpeechRecognitionModule.stop();
        } catch (e) { }
      };
    }, [])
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