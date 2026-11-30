import React, { useEffect } from 'react';
import { useLanguage } from '@/context/LanguageContext';
import { useSpeechSynthesis } from '@/hooks/useSpeechSynthesis';

interface SpeakableResponseProps {
  text: string;
  autoSpeak?: boolean;
  variant?: 'success' | 'error' | 'info';
}

/**
 * Displays text and optionally speaks it out loud.
 */
export default function SpeakableResponse({
  text,
  autoSpeak = true,
  variant = 'info',
}: SpeakableResponseProps) {
  const { language } = useLanguage();
  const { speak, stop, isSpeaking } = useSpeechSynthesis(language);

  useEffect(() => {
    if (autoSpeak && text) {
      speak(text, language);
    }
    return () => stop();
  }, [text, autoSpeak, language, speak, stop]);

  const bgColor =
    variant === 'success'
      ? 'bg-accent-50 border-accent-300 text-accent-800'
      : variant === 'error'
        ? 'bg-red-50 border-red-300 text-red-800'
        : 'bg-blue-50 border-blue-300 text-blue-800';

  return (
    <div
      className={`mx-4 rounded-xl border-2 p-4 ${bgColor}`}
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 text-xl">
          {variant === 'success' ? '✅' : variant === 'error' ? '❌' : '💬'}
        </span>
        <p className="flex-1 text-base leading-relaxed">{text}</p>
        {isSpeaking && (
          <button
            onClick={stop}
            className="shrink-0 rounded-lg bg-white/60 px-2 py-1 text-xs font-medium"
            aria-label="Stop speaking"
          >
            🔇
          </button>
        )}
      </div>
    </div>
  );
}
