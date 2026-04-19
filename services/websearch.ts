import { Linking } from 'react-native';
import { speak } from './speechService';
export const webSearch = (query: string) => {
  const url = `https://www.google.com/search?q=${encodeURIComponent(query)}`;
  Linking.openURL(url);
  speak(`Searching Google for ${query}`);
};