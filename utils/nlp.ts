import nlp from 'compromise';

export type ParsedCommand = {
  intent: string;
  entities: {
    contact?: string;
    destination?: string;
    app?: string;
    song?: string;
    message?: string;
    query?: string;
  };
};

export function parseCommand(text: string): ParsedCommand {
  const doc = nlp(text);
  const lower = text.toLowerCase();

  // ----- CALL -----
  if (doc.has('call') || lower.includes('call')) {
    const people = doc.people().out('array');
    const contact = people.length > 0 ? people[0] : extractAfterKeyword(lower, 'call');
    return { intent: 'CALL', entities: { contact } };
  }

  // ----- WHATSAPP / SEND MESSAGE -----
  if (doc.has('message') || lower.includes('whatsapp') || lower.includes('send message')) {
    let contact = '';
    let message = '';

    // Pattern: "send whatsapp message to [contact] saying [message]"
    const match = lower.match(/(?:send|message).*?(?:to)\s+([a-z]+)\s+(?:saying|that)\s+(.+)/i);
    if (match) {
      contact = match[1];
      message = match[2];
    } else {
      // Try to extract contact using compromise
      const people = doc.people().out('array');
      if (people.length > 0) {
        contact = people[0];
        // Everything after the contact might be the message
        const afterContact = text.substring(text.toLowerCase().indexOf(contact.toLowerCase()) + contact.length).trim();
        message = afterContact.replace(/^(saying|that)\s+/i, '').trim();
      } else {
        // Fallback: last word as contact (crude)
        const words = lower.split(' ');
        contact = words[words.length - 1];
      }
    }
    return { intent: 'WHATSAPP', entities: { contact, message } };
  }

  // ----- NAVIGATE -----
  if (doc.has('navigate') || lower.includes('take me to') || lower.includes('direction') || lower.includes('go to')) {
    const places = doc.places().out('array');
    const destination = places.length > 0 ? places[0] : extractAfterKeywords(lower, ['navigate', 'take me to', 'direction', 'go to']);
    return { intent: 'NAVIGATE', entities: { destination } };
  }

  // ----- PLAY MUSIC -----
  if (doc.has('play') || lower.includes('song') || lower.includes('music')) {
    const song = extractAfterKeywords(lower, ['play', 'song']);
    return { intent: 'PLAY_MUSIC', entities: { song } };
  }

  // ----- OPEN APP -----
  if (doc.has('open') || lower.includes('launch')) {
    const app = extractAfterKeywords(lower, ['open', 'launch']);
    return { intent: 'OPEN_APP', entities: { app } };
  }

  // ----- SEARCH / GOOGLE -----
  if (doc.has('search') || lower.includes('google') || lower.includes('look up')) {
    const query = extractAfterKeywords(lower, ['search', 'google', 'look up']);
    return { intent: 'SEARCH', entities: { query } };
  }

  // ----- TIME -----
  if (doc.has('time') || lower.includes('time')) {
    return { intent: 'TIME', entities: {} };
  }

  // ----- DATE -----
  if (doc.has('date') || lower.includes('date')) {
    return { intent: 'DATE', entities: {} };
  }

  // ----- LOCATION -----
  if (doc.has('location') || lower.includes('where am i') || lower.includes('location')) {
    return { intent: 'LOCATION', entities: {} };
  }

  // ----- BATTERY -----
  if (lower.includes('battery') || lower.includes('power')) {
    return { intent: 'BATTERY', entities: {} };
  }

  // ----- SHARE LOCATION -----
  if (lower.includes('share location') || lower.includes('send location')) {
    // Extract contact if present
    let contact = '';
    const shareMatch = lower.match(/(?:share|send)\s+location\s+(?:with|to)\s+([a-z\s]+)/i);
    if (shareMatch) {
      contact = shareMatch[1].trim();
    }
    return { intent: 'SHARE_LOCATION', entities: { contact } };
  }

  // ----- OBSTICAL DETECTION MODE -----
  if (text.includes('obstacle detection') || text.includes('safe mode') || text.includes('start detection')) {
  return { intent: 'OBSTACLE_DETECTION', entities: {} };
}

  // ----- UNKNOWN (fallback to search) -----
  return { intent: 'UNKNOWN', entities: { query: text } };
}

// Helper to extract text after a keyword
function extractAfterKeyword(text: string, keyword: string): string {
  const idx = text.indexOf(keyword);
  if (idx === -1) return '';
  return text.substring(idx + keyword.length).trim();
}

// Helper to try multiple keywords
function extractAfterKeywords(text: string, keywords: string[]): string {
  for (const kw of keywords) {
    const result = extractAfterKeyword(text, kw);
    if (result) return result;
  }
  return '';
}