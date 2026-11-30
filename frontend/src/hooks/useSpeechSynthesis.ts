import { useState, useCallback, useRef, useEffect } from 'react';

const LANGUAGE_MAP: Record<string, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  ml: 'ml-IN',
};

function getBcp47(lang: string): string {
  return LANGUAGE_MAP[lang] ?? lang;
}

interface SpeechSynthesisHook {
  speak: (text: string, language?: string) => void;
  stop: () => void;
  isSpeaking: boolean;
  isSupported: boolean;
}

/**
 * SpeechSynthesis API hook for text-to-speech output.
 */
export function useSpeechSynthesis(defaultLanguage = 'en'): SpeechSynthesisHook {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  const isSupported =
    typeof window !== 'undefined' && 'speechSynthesis' in window;

  const speak = useCallback(
    (text: string, language?: string) => {
      if (!isSupported) return;

      // Cancel any ongoing speech
      window.speechSynthesis.cancel();

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = getBcp47(language ?? defaultLanguage);
      utterance.rate = 0.9; // Slightly slower for clarity
      utterance.pitch = 1;

      // Try to pick a voice that matches the language
      const voices = window.speechSynthesis.getVoices();
      const targetLang = getBcp47(language ?? defaultLanguage);
      const matchingVoice = voices.find((v) => v.lang === targetLang) ??
        voices.find((v) => v.lang.startsWith(targetLang.split('-')[0]));
      if (matchingVoice) {
        utterance.voice = matchingVoice;
      }

      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);

      utteranceRef.current = utterance;
      window.speechSynthesis.speak(utterance);
    },
    [isSupported, defaultLanguage]
  );

  const stop = useCallback(() => {
    if (!isSupported) return;
    window.speechSynthesis.cancel();
    setIsSpeaking(false);
  }, [isSupported]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (isSupported) {
        window.speechSynthesis.cancel();
      }
    };
  }, [isSupported]);

  return { speak, stop, isSpeaking, isSupported };
}
