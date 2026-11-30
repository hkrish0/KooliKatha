import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/api/client';
import { AudioRecordingSession, RecorderFailure, type MediaDevicesLike, type MediaRecorderConstructorLike } from '@/lib/audioRecorder';
import { TranscriptionRequestError } from '@/api/transcription';
import { BrowserSpeechFailure, BrowserSpeechSession, getSpeechRecognition } from '@/lib/browserSpeech';

export type AudioTranscriptionState = 'idle' | 'requesting' | 'recording' | 'transcribing' | 'review' | 'error';

/** server: record audio and transcribe on the backend; browser: keyless in-browser recognition. */
export type VoiceInputMode = 'server' | 'browser' | 'none';

export function isBrowserSpeechSupported(): boolean {
  return typeof window !== 'undefined' && !!getSpeechRecognition(window);
}

export function useAudioRecorder({ language, mode }: { language: string; mode: VoiceInputMode }) {
  const [state, setState] = useState<AudioTranscriptionState>('idle');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [errorCode, setErrorCode] = useState('');
  const [transcript, setTranscript] = useState('');
  const [detectedLanguage, setDetectedLanguage] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const sessionRef = useRef<AudioRecordingSession | null>(null);
  const speechRef = useRef<BrowserSpeechSession | null>(null);
  const requestIdRef = useRef(0);
  const startedAtRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const uploadControllerRef = useRef<AbortController | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const stopRecordingRef = useRef<() => void>(() => undefined);

  const stopTimer = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
  }, []);

  const clearAudioUrl = useCallback(() => {
    if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
    audioUrlRef.current = null;
    setAudioUrl(null);
  }, []);

  const setAudioPreview = useCallback((blob: Blob) => {
    clearAudioUrl();
    const url = URL.createObjectURL(blob);
    audioUrlRef.current = url;
    setAudioUrl(url);
  }, [clearAudioUrl]);

  const transcribe = useCallback(async (blob: Blob, requestId: number) => {
    uploadControllerRef.current?.abort();
    const controller = new AbortController();
    uploadControllerRef.current = controller;
    setState('transcribing');
    setErrorCode('');
    try {
      const result = await api.transcribeAudio(blob, language, controller.signal);
      if (requestId !== requestIdRef.current) return;
      setTranscript(result.text);
      setDetectedLanguage(result.language);
      setState('review');
    } catch (error) {
      if (requestId !== requestIdRef.current || controller.signal.aborted) return;
      const code = error instanceof TranscriptionRequestError
        ? error.code
        : error instanceof RecorderFailure
          ? error.code
          : 'NETWORK_ERROR';
      setErrorCode(code);
      setState('error');
    }
  }, [language]);

  const startTimer = useCallback(() => {
    startedAtRef.current = Date.now();
    timerRef.current = setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAtRef.current) / 1000);
      setElapsedSeconds(elapsed);
      if (elapsed >= 120) stopRecordingRef.current();
    }, 250);
  }, []);

  const startBrowserListening = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setState('requesting');
    setErrorCode('');
    setTranscript('');
    setDetectedLanguage(null);
    setElapsedSeconds(0);
    setAudioBlob(null);
    clearAudioUrl();

    const speech = new BrowserSpeechSession(
      getSpeechRecognition(window),
      language,
      (text) => { if (requestId === requestIdRef.current) setTranscript(text); },
      (error) => {
        if (requestId !== requestIdRef.current) return;
        stopTimer();
        speechRef.current = null;
        setErrorCode(error.code);
        setState('error');
      }
    );
    speechRef.current = speech;
    try {
      await speech.start();
      if (requestId !== requestIdRef.current) {
        speech.cancel();
        return;
      }
      setState('recording');
      startTimer();
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      speechRef.current = null;
      setErrorCode(error instanceof BrowserSpeechFailure ? error.code : 'MICROPHONE_ERROR');
      setState('error');
    }
  }, [clearAudioUrl, language, startTimer, stopTimer]);

  const startRecording = useCallback(async () => {
    if (mode === 'none') {
      setErrorCode('STT_NOT_CONFIGURED');
      setState('error');
      return;
    }
    if (mode === 'browser') {
      await startBrowserListening();
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof window === 'undefined' || !window.MediaRecorder) {
      setErrorCode('UNSUPPORTED_BROWSER');
      setState('error');
      return;
    }

    const requestId = ++requestIdRef.current;
    setState('requesting');
    setErrorCode('');
    setTranscript('');
    setDetectedLanguage(null);
    setElapsedSeconds(0);
    setAudioBlob(null);
    clearAudioUrl();

    const devices = navigator.mediaDevices as unknown as MediaDevicesLike;
    const Recorder = window.MediaRecorder as unknown as MediaRecorderConstructorLike;
    const session = new AudioRecordingSession(devices, Recorder, () => {
      if (requestId !== requestIdRef.current) return;
      stopTimer();
      setErrorCode('RECORDING_INTERRUPTED');
      setState('error');
    });
    sessionRef.current = session;

    try {
      await session.start();
      if (requestId !== requestIdRef.current) {
        await session.cancel();
        return;
      }
      setState('recording');
      startTimer();
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      setErrorCode(error instanceof RecorderFailure ? error.code : 'MICROPHONE_ERROR');
      setState('error');
    }
  }, [clearAudioUrl, mode, startBrowserListening, startTimer, stopTimer]);

  const stopRecording = useCallback(async () => {
    const speech = speechRef.current;
    if (speech && state === 'recording') {
      const requestId = requestIdRef.current;
      stopTimer();
      setState('transcribing');
      try {
        const text = await speech.stop();
        if (requestId !== requestIdRef.current) return;
        speechRef.current = null;
        setTranscript(text);
        setDetectedLanguage(language);
        setState('review');
      } catch (error) {
        if (requestId !== requestIdRef.current) return;
        speechRef.current = null;
        setErrorCode(error instanceof BrowserSpeechFailure ? error.code : 'RECORDING_FAILED');
        setState('error');
      }
      return;
    }

    const session = sessionRef.current;
    if (!session || state !== 'recording') return;
    const requestId = requestIdRef.current;
    stopTimer();
    setElapsedSeconds(Math.floor((Date.now() - startedAtRef.current) / 1000));
    setState('transcribing');
    try {
      const blob = await session.stop();
      if (requestId !== requestIdRef.current) return;
      sessionRef.current = null;
      if (!blob) {
        setState('idle');
        return;
      }
      setAudioBlob(blob);
      setAudioPreview(blob);
      await transcribe(blob, requestId);
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      setErrorCode(error instanceof RecorderFailure ? error.code : 'RECORDING_FAILED');
      setState('error');
    }
  }, [language, setAudioPreview, state, stopTimer, transcribe]);

  useEffect(() => {
    stopRecordingRef.current = () => { void stopRecording(); };
  }, [stopRecording]);

  const cancel = useCallback(async () => {
    ++requestIdRef.current;
    stopTimer();
    uploadControllerRef.current?.abort();
    uploadControllerRef.current = null;
    speechRef.current?.cancel();
    speechRef.current = null;
    const session = sessionRef.current;
    sessionRef.current = null;
    await session?.cancel();
    setElapsedSeconds(0);
    setTranscript('');
    setDetectedLanguage(null);
    setAudioBlob(null);
    clearAudioUrl();
    setErrorCode('');
    setState('idle');
  }, [clearAudioUrl, stopTimer]);

  const retryTranscription = useCallback(async () => {
    if (!audioBlob) {
      await startRecording();
      return;
    }
    const requestId = ++requestIdRef.current;
    await transcribe(audioBlob, requestId);
  }, [audioBlob, startRecording, transcribe]);

  const startNewRecording = useCallback(async () => {
    await cancel();
    await startRecording();
  }, [cancel, startRecording]);

  useEffect(() => () => {
    ++requestIdRef.current;
    stopTimer();
    uploadControllerRef.current?.abort();
    speechRef.current?.cancel();
    void sessionRef.current?.cancel();
    if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
  }, [stopTimer]);

  return {
    state,
    elapsedSeconds,
    errorCode,
    transcript,
    setTranscript,
    detectedLanguage,
    audioUrl,
    isSupported: mode === 'browser'
      ? isBrowserSpeechSupported()
      : typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof window !== 'undefined' && !!window.MediaRecorder,
    startRecording,
    stopRecording,
    cancel,
    retryTranscription,
    startNewRecording,
  };
}
