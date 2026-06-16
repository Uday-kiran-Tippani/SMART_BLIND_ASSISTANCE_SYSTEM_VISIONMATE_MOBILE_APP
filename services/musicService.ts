import { Linking } from 'react-native';
import { speak } from './speechService';

export async function playMusic(songName: string): Promise<void> {
  const query = encodeURIComponent(songName);
  // Try opening YouTube Music first; fallback to regular YouTube
  const url = `https://music.youtube.com/search?q=${query}`;
  Linking.openURL(url).catch(() => {
    // Fallback to YouTube app if installed
    Linking.openURL(`https://www.youtube.com/results?search_query=${query}`);
  });
  await speak(`Searching for ${songName} on YouTube Music.`);
}