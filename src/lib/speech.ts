/**
 * Pure frontend speech synthesis helper using browser Web Speech API.
 * Hardened for Android Chrome / Edge where voices load asynchronously
 * via `voiceschanged` and speechSynthesis can stall in a paused state.
 */

let cachedVoices: SpeechSynthesisVoice[] = [];
let listenersBound = false;

export function isSpeechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

function refreshVoices(): SpeechSynthesisVoice[] {
  if (!isSpeechSupported()) return [];
  const voices = window.speechSynthesis.getVoices();
  if (voices.length > 0) {
    cachedVoices = voices;
  }
  return cachedVoices;
}

function ensureVoiceListener(): void {
  if (!isSpeechSupported() || listenersBound) return;
  listenersBound = true;
  refreshVoices();
  if (typeof window.speechSynthesis.addEventListener === 'function') {
    window.speechSynthesis.addEventListener('voiceschanged', refreshVoices);
  }
}

function pickVoice(accent: 'en-US' | 'en-GB'): SpeechSynthesisVoice | null {
  ensureVoiceListener();
  const voices = refreshVoices();
  if (!voices.length) return null;

  const target = accent.toLowerCase();
  const targetAlt = target.replace('-', '_'); // Android TTS often uses en_US / en_GB

  const matchesLang = (v: SpeechSynthesisVoice) => {
    const lang = v.lang.toLowerCase();
    return lang === target || lang === targetAlt || lang.startsWith(target) || lang.startsWith(targetAlt);
  };

  // Prefer Google / local crisp voices on Android
  const preferredAndroid = voices.find(
    (v) => matchesLang(v) && /google|natural|enhanced/i.test(v.name) && !/compact/i.test(v.name)
  );
  if (preferredAndroid) return preferredAndroid;

  const exact = voices.find((v) => matchesLang(v) && !/compact/i.test(v.name));
  if (exact) return exact;

  return voices.find((v) => v.lang.toLowerCase().startsWith('en')) ?? null;
}

export function speakText(
  text: string,
  options: { accent?: 'en-US' | 'en-GB'; rate?: number } = {}
): boolean {
  if (!isSpeechSupported() || !text.trim()) return false;
  const { accent = 'en-US', rate = 0.95 } = options;

  try {
    ensureVoiceListener();
    const synth = window.speechSynthesis;
    synth.cancel();
    // Android Chrome sometimes remains paused after backgrounding the tab
    if (synth.paused) {
      synth.resume();
    }

    const cleaned = text
      .replace(/\.{3}|…/g, ' something ')
      .replace(/\bsb\.\s*/gi, 'somebody ')
      .replace(/\bsth\.\s*/gi, 'something ')
      .replace(/\s+/g, ' ')
      .trim();

    const utterance = new SpeechSynthesisUtterance(cleaned);
    utterance.lang = accent;
    utterance.rate = Math.max(0.5, Math.min(1.5, rate));
    utterance.pitch = 1;

    const voice = pickVoice(accent);
    if (voice) {
      utterance.voice = voice;
    }

    synth.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export function stopSpeaking(): void {
  if (isSpeechSupported()) {
    window.speechSynthesis.cancel();
  }
}
