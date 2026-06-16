import * as Battery from 'expo-battery';
import { speak } from './speechService';

export async function getBatteryStatus() {
  try {
    const batteryLevel = await Battery.getBatteryLevelAsync();
    const batteryState = await Battery.getBatteryStateAsync();
    const isCharging = batteryState === Battery.BatteryState.CHARGING || batteryState === Battery.BatteryState.FULL;
    const levelPercent = Math.round(batteryLevel * 100);
    let message = `Battery is at ${levelPercent} percent.`;
    if (isCharging) {
      message += ' It is currently charging.';
    }
    await speak(message);
  } catch (error) {
    console.error('Battery error:', error);
    await speak('Sorry, I could not get the battery status.');
  }
}