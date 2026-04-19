import { Audio } from 'expo-av';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImageManipulator from 'expo-image-manipulator';
import { useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import {
  Dimensions,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import NcnnDetector from '../modules/ncnn-detector';
import { speak } from '../services/speechService';

const COCO_CLASSES = [
  "person", "bicycle", "car", "motorcycle", "airplane", "bus", "train", "truck", "boat", "traffic light",
  "fire hydrant", "stop sign", "parking meter", "bench", "bird", "cat", "dog", "horse", "sheep", "cow",
  "elephant", "bear", "zebra", "giraffe", "backpack", "umbrella", "handbag", "tie", "suitcase", "frisbee",
  "skis", "snowboard", "sports ball", "kite", "baseball bat", "baseball glove", "skateboard", "surfboard",
  "tennis racket", "bottle", "wine glass", "cup", "fork", "knife", "spoon", "bowl", "banana", "apple",
  "sandwich", "orange", "broccoli", "carrot", "hot dog", "pizza", "donut", "cake", "chair", "couch",
  "potted plant", "bed", "dining table", "toilet", "tv", "laptop", "mouse", "remote", "keyboard", "cell phone",
  "microwave", "oven", "toaster", "sink", "refrigerator", "book", "clock", "vase", "scissors", "teddy bear",
  "hair drier", "toothbrush"
];
const { width: screenWidth, height: screenHeight } = Dimensions.get('window');

// Lane definition (normalised coordinates 0..1)
const LANE = {
  left: 0.3,
  right: 0.7,
  top: 0.5,
  bottom: 0.9,
};

// Cooldown per obstacle type (ms)
const ALERT_COOLDOWN = 6000;

export default function ObstacleDetector() {
  const router = useRouter();
  const [detections, setDetections] = useState<any[]>([]);
  const [modelLoaded, setModelLoaded] = useState(false);
  const cameraRef = useRef<any>(null);
  const frameInterval = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastAlertTime = useRef<{ [key: string]: number }>({});
  const emptyFrames = useRef(0);
  const isProcessing = useRef(false);
  const [permission, requestPermission] = useCameraPermissions();

  // Load model and request camera permission
  useEffect(() => {
    (async () => {
      // Set audio mode to allow Google Maps to speak in background
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        staysActiveInBackground: true,
        playsInSilentModeIOS: true,
        shouldDuckAndroid: true,      // Lower volume of our app when Maps speaks
        playThroughEarpieceAndroid: false,
      });

      if (!permission?.granted) {
        await requestPermission();
      }
      if (permission?.granted) {
        try {
          const loaded = await NcnnDetector.loadModel();
          setModelLoaded(loaded);
          if (loaded) {
            console.log('Model loaded');
            speak('Obstacle detection model successfully loaded. Scanning environment.');
          } else {
            console.log('Model load returned false');
            speak('Critical error. The neural network failed to initialize.');
          }
        } catch (error) {
          console.error('Failed to load model:', error);
          speak('Failed to load obstacle detection model due to an exception.');
        }
      }
    })();
    return () => {
      if (frameInterval.current) clearInterval(frameInterval.current);
    };
  }, [permission]);

  // Capture and detect every 1 second
  useEffect(() => {
    if (permission?.granted && modelLoaded) {
      frameInterval.current = setInterval(captureAndDetect, 1000);
    }
    return () => {
      if (frameInterval.current !== null) {
        clearInterval(frameInterval.current);
      }
    };
  }, [permission, modelLoaded]);

  const captureAndDetect = async () => {
    if (!cameraRef.current || !modelLoaded || isProcessing.current) return;

    try {
      isProcessing.current = true;
      const photo = await cameraRef.current?.takePictureAsync({
        base64: true,
        quality: 0.5,
        skipProcessing: true,
      });
      if (!photo || !photo.base64) return;

      const manipulated = await ImageManipulator.manipulateAsync(
        photo.uri,
        [{ resize: { width: 640, height: 640 } }],
        { base64: true, compress: 0.8, format: ImageManipulator.SaveFormat.JPEG }
      );

      const results = await NcnnDetector.detectFromBase64(manipulated.base64);
      setDetections(results || []);

      if (!results || results.length === 0) {
        emptyFrames.current++;
        if (emptyFrames.current === 7) { // Wait 7 consecutive empty frames (7 seconds)
          speak("Scanner is actively processing, but no objects are currently detected.");
        }
        return; // skip alerting logic if nothing found
      }

      emptyFrames.current = 0; // reset the counter if something is seen

      const now = Date.now();
      results.forEach((det: any) => {
        if (!isInLane(det)) return;

        // Javascript-Side Dynamic Filtration System
        // 1. Ignore tiny microscopic "flickers" that the INT8 model hallucinates
        if (det.width < 0.1 || det.height < 0.1) return;
        
        // 2. Ignore weak predictions (we can adjust this over Wi-Fi!)
        if (det.confidence < 0.60) return;

        // 3. Global Class Cooldown: Stop the speech loop. If it sees a pothole, 
        // ignore ALL potholes for 6 seconds, even if it moves coordinates!
        const key = `${det.classId}`;
        if (lastAlertTime.current[key] && now - lastAlertTime.current[key] < ALERT_COOLDOWN) {
          return;
        }

        const direction = getHorizontalDirection(det);
        const message = generateAlertMessage(det, direction);
        speak(message);

        lastAlertTime.current[key] = now;
      });
    } catch (error) {
      console.error('Detection error:', error);
    } finally {
      isProcessing.current = false;
    }
  };

  const isInLane = (det: any): boolean => {
    const detLeft = det.x;
    const detRight = det.x + det.width;
    const detTop = det.y;
    const detBottom = det.y + det.height;

    return (
      detRight > LANE.left &&
      detLeft < LANE.right &&
      detBottom > LANE.top &&
      detTop < LANE.bottom
    );
  };

  const getHorizontalDirection = (det: any): 'left' | 'center' | 'right' => {
    const laneCenter = (LANE.left + LANE.right) / 2;
    const obstacleCenter = det.x + det.width / 2;
    const offset = obstacleCenter - laneCenter;

    if (offset < -0.1) return 'left';
    if (offset > 0.1) return 'right';
    return 'center';
  };

  const generateAlertMessage = (det: any, direction: string): string => {
    const prefix = direction === 'left' ? 'slightly left' : direction === 'right' ? 'slightly right' : 'ahead';

    if (det.classId < 100) {
      if (det.classId === 1) {
        return `Pothole ${prefix}, move ${direction === 'center' ? 'carefully' : `to the ${direction}`}`;
      }
      if (det.classId === 0) {
        return `Speed breaker ${prefix}, slow down`;
      }
      if (det.classId === 2) {
        return `Unpaved road ${prefix}, watch your step`;
      }
      return `Obstacle ${prefix}`;
    } else {
      const cocoId = det.classId - 100;
      const objectName = COCO_CLASSES[cocoId] || "object";
      return `${objectName} ${prefix}`;
    }
  };

  const exitDetection = () => {
    router.back();
  };

  if (!permission) return <View />;
  if (!permission.granted) return <Text>No camera access</Text>;

  return (
    <View style={styles.container}>
      <CameraView ref={cameraRef} style={styles.camera} facing="back" />

      <View style={styles.laneOverlay} />

      {detections.map((det, idx) => {
        const isCoco = det.classId >= 100;
        const labelText = isCoco ?
          (COCO_CLASSES[det.classId - 100] || 'object') :
          (det.classId === 0 ? 'speed breaker' : det.classId === 1 ? 'pothole' : 'unpaved road');

        return (
          <View
            key={idx}
            style={[
              styles.detectionBox,
              {
                left: det.x * screenWidth,
                top: det.y * screenHeight,
                width: det.width * screenWidth,
                height: det.height * screenHeight,
                borderColor: isInLane(det) ? 'red' : '#4DB8FF',
              },
            ]}
          >
            <Text style={{ backgroundColor: isInLane(det) ? 'red' : '#4DB8FF', color: 'white', alignSelf: 'flex-start', padding: 2, fontSize: 12, fontWeight: 'bold' }}>
              {labelText} ({Math.round(det.confidence * 100)}%)
            </Text>
          </View>
        );
      })}

      <TouchableOpacity style={styles.exitButton} onPress={exitDetection}>
        <Text style={styles.exitText}>Exit Detection</Text>
      </TouchableOpacity>

      <Text style={styles.status}>Detection active</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  camera: { flex: 1 },
  laneOverlay: {
    position: 'absolute',
    left: LANE.left * screenWidth,
    right: (1 - LANE.right) * screenWidth,
    top: LANE.top * screenHeight,
    bottom: (1 - LANE.bottom) * screenHeight,
    borderWidth: 2,
    borderColor: 'rgba(0, 255, 0, 0.5)',
    backgroundColor: 'rgba(0, 255, 0, 0.2)',
    pointerEvents: 'none',
    borderTopWidth: 1,
    transform: [
      { perspective: 800 },
      { rotateX: '60deg' },
      { scaleY: 2.5 },
      { scaleX: 1.5 }
    ],
  },
  detectionBox: {
    position: 'absolute',
    borderWidth: 2,
    pointerEvents: 'none',
  },
  exitButton: {
    position: 'absolute',
    top: 40,
    right: 20,
    backgroundColor: 'rgba(255, 0, 0, 0.7)',
    padding: 10,
    borderRadius: 5,
  },
  exitText: {
    color: 'white',
    fontWeight: 'bold',
  },
  status: {
    position: 'absolute',
    top: 40,
    left: 20,
    color: 'white',
    backgroundColor: 'rgba(0,0,0,0.5)',
    padding: 8,
    borderRadius: 5,
  },
});