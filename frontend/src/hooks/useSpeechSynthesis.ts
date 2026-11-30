import { useState, useCallback, useRef, useEffect } from 'react';

const LANGUAGE_MAP: Record<string, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  ml: 'ml-IN',
};

function getBcp47(lang: string): string {
  return LANGUAGE_MAP[lang] ?? lang;
}

function findVoice(voices: SpeechSynthesisVoice[], target: string): SpeechSynthesisVoice | undefined {
  const normalized = (lang: string) => lang.replace('_', '-').toLowerCase();
  const wanted = normalized(target);
  return voices.find((v) => normalized(v.lang) === wanted) ??
    voices.find((v) => normalized(v.lang).split('-')[0] === wanted.split('-')[0]);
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
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() =>
    isSupported ? window.speechSynthesis.getVoices() : []
  );

  // Chrome loads its voice list asynchronously.
  useEffect(() => {
    if (!isSupported) return;
    const update = () => setVoices(window.speechSynthesis.getVoices());
    update();
    window.speechSynthesis.addEventListener('voiceschanged', update);
    return () => window.speechSynthesis.removeEventListener('voiceschanged', update);
  }, [isSupported]);

  const speak = useCallback(
    (text: string, language?: string) => {
      if (!isSupported) return;

      // Only speak with a voice for this language. Without one (e.g. no
      // Malayalam voice on macOS) the browser reads the text with a
      // wrong-language voice, so the reply is shown as text only.
      const targetLang = getBcp47(language ?? defaultLanguage);
      const matchingVoice = findVoice(voices, targetLang);
      if (!matchingVoice) return;

      // Cancel any ongoing speech
      window.speechSynthesis.cancel();

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = targetLang;
      utterance.rate = 0.9; // Slightly slower for clarity
      utterance.pitch = 1;
      utterance.voice = matchingVoice;

      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);

      utteranceRef.current = utterance;
      window.speechSynthesis.speak(utterance);
    },
    [isSupported, defaultLanguage, voices]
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
