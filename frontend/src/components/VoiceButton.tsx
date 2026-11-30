import React from 'react';
import { useLanguage } from '@/context/LanguageContext';

interface VoiceButtonProps {
  state: 'idle' | 'recording' | 'processing';
  elapsedSeconds?: number;
  processingLabel?: string;
  onPress: () => void;
  disabled?: boolean;
}

/** Large primary microphone control with a recording timer and explicit stop state. */
export default function VoiceButton({
  state,
  elapsedSeconds = 0,
  processingLabel,
  onPress,
  disabled = false,
}: VoiceButtonProps) {
  const { t } = useLanguage();
  const label = state === 'recording'
    ? `${t('recordingStatus')} · ${formatElapsed(elapsedSeconds)}`
    : state === 'processing'
      ? processingLabel ?? t('transcribingStatus')
      : t('tapToSpeak');

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="relative flex items-center justify-center">
        {state === 'recording' && (
          <>
            <span className="voice-btn-pulse absolute h-24 w-24 rounded-full bg-red-400 md:h-28 md:w-28" />
            <span className="voice-btn-pulse absolute h-24 w-24 rounded-full bg-red-400 md:h-28 md:w-28" style={{ animationDelay: '0.4s' }} />
          </>
        )}
        <button
          type="button"
          onClick={onPress}
          disabled={state === 'processing' || disabled}
          aria-label={state === 'recording' ? t('stopRecording') : label}
          aria-pressed={state === 'recording'}
          className={`relative z-10 flex h-20 w-20 items-center justify-center rounded-full text-3xl shadow-lg transition-all active:scale-95 md:h-24 md:w-24 md:text-4xl ${
            state === 'recording'
              ? 'bg-red-500 text-white shadow-red-200'
              : state === 'processing'
                ? 'bg-gray-400 text-white cursor-wait'
                : 'bg-primary-500 text-white hover:bg-primary-600 shadow-primary-200'
          }`}
        >
          {state === 'processing' ? (
            <svg className="h-8 w-8 animate-spin" fill="none" viewBox="0 0 24 24" aria-hidden="true">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
            </svg>
          ) : state === 'recording' ? (
            <svg className="h-8 w-8 md:h-10 md:w-10" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <rect x="6" y="6" width="12" height="12" rx="2" />
            </svg>
          ) : (
            <svg className="h-8 w-8 md:h-10 md:w-10" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3z" />
              <path d="M17 11c0 2.76-2.24 5-5 5s-5-2.24-5-5H5c0 3.53 2.61 6.43 6 6.92V21h2v-3.08c3.39-.49 6-3.39 6-6.92h-2z" />
            </svg>
          )}
        </button>
      </div>
      <p className={`text-center text-sm font-medium ${state === 'recording' ? 'text-red-500' : 'text-gray-500'}`} role="status" aria-live="polite">
        {label}
      </p>
    </div>
  );
}

function formatElapsed(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60).toString().padStart(2, '0');
  const seconds = (totalSeconds % 60).toString().padStart(2, '0');
  return `${minutes}:${seconds}`;
}
