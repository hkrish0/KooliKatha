import React, { useCallback, useEffect, useState } from 'react';
import { useLanguage } from '@/context/LanguageContext';
import { useWorker } from '@/context/WorkerContext';
import { isBrowserSpeechSupported, useAudioRecorder, type VoiceInputMode } from '@/hooks/useAudioRecorder';
import { api } from '@/api/client';
import type { ParsedVoiceResult } from '@/types';
import VoiceButton from './VoiceButton';
import ConfirmationCard from './ConfirmationCard';
import SpeakableResponse from './SpeakableResponse';
import type { TranslationKey } from '@/i18n';

type FlowState = 'idle' | 'processing' | 'confirming' | 'querying' | 'saved' | 'error';

export default function VoiceAssistant({ onSaved }: { onSaved?: () => void }) {
  const { language, t } = useLanguage();
  const { workerId } = useWorker();
  const [flowState, setFlowState] = useState<FlowState>('idle');
  const [parsedResult, setParsedResult] = useState<ParsedVoiceResult | null>(null);
  const [responseMessage, setResponseMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [typedText, setTypedText] = useState('');
  const [providerConfigured, setProviderConfigured] = useState<boolean | null>(null);
  const [providerStatusFailed, setProviderStatusFailed] = useState(false);

  useEffect(() => {
    let active = true;
    api.getTranscriptionStatus().then((status) => {
      if (active) setProviderConfigured(status.configured);
    }).catch(() => {
      if (active) setProviderStatusFailed(true);
    });
    return () => { active = false; };
  }, []);

  const [serverUnavailable, setServerUnavailable] = useState(false);
  const [browserSpeech] = useState(isBrowserSpeechSupported);
  // Server transcription when configured; otherwise (or if the provider is out of
  // credit) the browser's own speech recognition, so voice works without an API key.
  const statusKnown = providerConfigured !== null || providerStatusFailed;
  const voiceMode: VoiceInputMode = providerConfigured === true && !serverUnavailable
    ? 'server'
    : statusKnown && browserSpeech ? 'browser' : 'none';
  const audio = useAudioRecorder({ language, mode: voiceMode });

  useEffect(() => {
    if (audio.errorCode === 'STT_PROVIDER_UNAVAILABLE' && browserSpeech) setServerUnavailable(true);
  }, [audio.errorCode, browserSpeech]);

  // A new recording starts a new entry: drop the previous result, answer or card,
  // otherwise the new transcript stays hidden behind the old 'saved'/'error' state.
  useEffect(() => {
    if (audio.state !== 'requesting') return;
    setParsedResult(null);
    setResponseMessage('');
    setFlowState('idle');
  }, [audio.state]);

  const resetAudio = audio.cancel;

  const processTranscript = useCallback(async (rawText: string) => {
    const text = rawText.trim();
    if (!text) return;
    setResponseMessage('');
    setParsedResult(null);
    setFlowState('processing');
    try {
      const result = await api.parseVoice(text, language);
      if (result.type === 'payment' && result.data?.settlesBalance && workerId) {
        // "I got the balance amount": the amount is what the records say is owed.
        const { outstandingBalance } = await api.getDashboard(workerId);
        if (outstandingBalance <= 0) {
          setResponseMessage(t('nothingOwed'));
          setFlowState('idle');
          void resetAudio();
          return;
        }
        result.data = { ...result.data, amount: outstandingBalance, paymentType: 'full' };
      }
      setParsedResult(result);
      if (result.type === 'work_log' || result.type === 'payment') {
        setFlowState('confirming');
      } else if (result.type === 'query' && workerId) {
        setParsedResult(null);
        setFlowState('querying');
        const answer = await api.queryVoice(workerId, text, language);
        setResponseMessage(answer.spokenResponse || answer.displayResponse);
        setFlowState('idle');
        void resetAudio(); // question answered: clear its transcript
      } else {
        setResponseMessage(t('didNotUnderstand'));
        setFlowState('error');
      }
    } catch (error) {
      setResponseMessage(error instanceof Error ? error.message : t('errorOccurred'));
      setFlowState('error');
    }
  }, [language, workerId, t, resetAudio]);

  const handleMicPress = () => {
    setResponseMessage('');
    if (audio.state === 'recording') void audio.stopRecording();
    else void audio.startNewRecording();
  };

  const submitText = async (event: React.FormEvent) => {
    event.preventDefault();
    const text = typedText.trim();
    if (!text) return;
    setTypedText('');
    await processTranscript(text);
  };

  const savedMessage = (type: 'work_log' | 'payment', balance: number) => {
    if (language === 'hi') {
      return `${type === 'work_log' ? 'रिकॉर्ड' : 'भुगतान'} सेव हो गया। आपकी ${balance} रुपये मज़दूरी बाकी है।`;
    }
    if (language === 'ml') {
      return `${type === 'work_log' ? 'ജോലി രേഖ' : 'കിട്ടിയ പണം'} സേവ് ചെയ്തു. നിങ്ങൾക്ക് ${balance} രൂപ കൂലി ഇനിയും കിട്ടാനുണ്ട്.`;
    }
    return `${type === 'work_log' ? 'Record' : 'Payment'} saved. Wages still owed to you: ₹${balance.toLocaleString('en-IN')}.`;
  };

  const handleConfirm = async () => {
    if (!workerId || !parsedResult) return;
    setSaving(true);
    try {
      if (parsedResult.type === 'work_log') {
        await api.createWorkLog(workerId, parsedResult.data);
        const dashboard = await api.getDashboard(workerId);
        setResponseMessage(savedMessage('work_log', dashboard.outstandingBalance));
      } else if (parsedResult.type === 'payment') {
        await api.createPayment(workerId, parsedResult.data);
        const dashboard = await api.getDashboard(workerId);
        setResponseMessage(savedMessage('payment', dashboard.outstandingBalance));
      }
      setFlowState('saved');
      void audio.cancel(); // entry saved: clear its transcript and recording
      onSaved?.();
    } catch (error) {
      setResponseMessage(error instanceof Error ? error.message : t('errorOccurred'));
      setFlowState('error');
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    setParsedResult(null);
    setResponseMessage('');
    setFlowState('idle');
  };

  const handleDismiss = () => {
    setResponseMessage('');
    setParsedResult(null);
    setFlowState('idle');
  };

  const audioErrorMessage = audio.errorCode ? getAudioErrorMessage(audio.errorCode, t) : '';
  const isAudioBusy = audio.state === 'requesting' || audio.state === 'recording' || audio.state === 'transcribing';
  const buttonState = audio.state === 'recording'
    ? 'recording'
    : isAudioBusy || flowState === 'processing' || flowState === 'querying'
      ? 'processing'
      : 'idle';
  const canRecord = voiceMode !== 'none' && audio.isSupported && flowState !== 'processing' && flowState !== 'querying';

  return (
    <div className="flex flex-col items-center gap-5">
      <VoiceButton
        state={buttonState}
        elapsedSeconds={audio.elapsedSeconds}
        processingLabel={audio.state === 'requesting' ? t('requestingMicrophone') : t('transcribingStatus')}
        onPress={handleMicPress}
        disabled={!canRecord}
      />

      {!statusKnown && <p className="voice-support-note" role="status">{t('checkingVoiceSetup')}</p>}
      {voiceMode === 'browser' && <p className="voice-support-note" role="status">{t(serverUnavailable ? 'switchedToBrowserVoice' : 'browserVoiceNote')}</p>}
      {voiceMode === 'none' && statusKnown && <p className="voice-support-note" role="status">{t('voiceNeedsChrome')}</p>}
      {!audio.isSupported && voiceMode === 'server' && <p className="voice-support-note" role="status">{t('unsupportedBrowser')}</p>}

      {voiceMode === 'browser' && audio.state === 'recording' && (
        <div className="voice-live-transcript" aria-live="polite">
          <span>{t('liveTranscript')}</span>
          <p>{audio.transcript || '…'}</p>
        </div>
      )}

      {isAudioBusy && (
        <button type="button" className="voice-cancel-button" onClick={() => void audio.cancel()}>
          {t('cancelRecording')}
        </button>
      )}

      {audio.audioUrl && (
        <div className="voice-audio-preview">
          <label htmlFor="recorded-audio">{t('recordingStatus')}</label>
          <audio id="recorded-audio" controls preload="metadata" src={audio.audioUrl} />
        </div>
      )}

      {audio.state === 'review' && flowState === 'idle' && (
        <section className="voice-transcript-review" aria-labelledby="voice-transcript-heading">
          <h3 id="voice-transcript-heading">{t('reviewTranscript')}</h3>
          {audio.detectedLanguage && <p className="voice-detected-language">{t('detectedLanguage')}: {audio.detectedLanguage}</p>}
          <label htmlFor="voice-transcript">{t('transcriptLabel')}</label>
          <textarea
            id="voice-transcript"
            value={audio.transcript}
            onChange={(event) => audio.setTranscript(event.target.value)}
            rows={4}
          />
          <div className="voice-review-actions">
            <button type="button" onClick={() => void processTranscript(audio.transcript)} disabled={!audio.transcript.trim()}>
              {t('extractDetails')}
            </button>
            <button type="button" className="voice-secondary-button" onClick={() => void audio.startNewRecording()}>
              {t('recordAgain')}
            </button>
          </div>
        </section>
      )}

      {audio.state === 'error' && audioErrorMessage && !(audio.errorCode === 'STT_PROVIDER_UNAVAILABLE' && voiceMode === 'browser') && (
        <div className="w-full">
          <SpeakableResponse text={audioErrorMessage} variant="error" />
          <div className="voice-review-actions mt-3">
            <button type="button" onClick={() => void (audio.audioUrl ? audio.retryTranscription() : audio.startNewRecording())} disabled={!canRecord}>
              {audio.audioUrl ? t('retryTranscription') : t('tryAgain')}
            </button>
            {audio.audioUrl && <button type="button" className="voice-secondary-button" onClick={() => void audio.startNewRecording()} disabled={!canRecord}>{t('recordAgain')}</button>}
          </div>
        </div>
      )}

      <form className="voice-text-form" onSubmit={submitText}>
        <label htmlFor="voice-text">{t('textFallback')}</label>
        <div><input id="voice-text" value={typedText} onChange={(event) => setTypedText(event.target.value)} placeholder={t('textPlaceholder')} /><button disabled={!typedText.trim() || flowState === 'processing'}>{t('send')}</button></div>
      </form>

      {flowState === 'confirming' && parsedResult && (
        <ConfirmationCard
          type={parsedResult.type as 'work_log' | 'payment'}
          data={parsedResult.data}
          onChange={(data) => setParsedResult({ ...parsedResult, data })}
          onConfirm={handleConfirm}
          onCancel={handleCancel}
          saving={saving}
        />
      )}

      {flowState === 'saved' && responseMessage && (
        <div className="w-full">
          <SpeakableResponse text={responseMessage} variant="success" />
          <div className="mt-3 flex justify-center"><button type="button" onClick={handleDismiss} className="rounded-lg bg-gray-100 px-6 py-2 text-sm font-medium text-gray-600 hover:bg-gray-200">OK</button></div>
        </div>
      )}

      {flowState === 'error' && responseMessage && (
        <div className="w-full">
          <SpeakableResponse text={responseMessage} variant="error" />
          <div className="mt-3 flex justify-center"><button type="button" onClick={handleDismiss} className="rounded-lg bg-gray-100 px-6 py-2 text-sm font-medium text-gray-600 hover:bg-gray-200">{t('tryAgain')}</button></div>
        </div>
      )}

      {flowState === 'idle' && responseMessage && !parsedResult && <SpeakableResponse text={responseMessage} variant="info" />}
    </div>
  );
}

function getAudioErrorMessage(code: string, t: (key: TranslationKey) => string): string {
  const translationByCode: Record<string, TranslationKey> = {
    STT_NOT_CONFIGURED: 'voiceProviderUnconfigured',
    STATUS_UNAVAILABLE: 'voiceStatusUnavailable',
    UNSUPPORTED_BROWSER: 'unsupportedBrowser',
    UNSUPPORTED_AUDIO_FORMAT: 'unsupportedAudioFormat',
    MICROPHONE_PERMISSION_DENIED: 'microphonePermissionDenied',
    MICROPHONE_NOT_FOUND: 'microphoneNotFound',
    MICROPHONE_BUSY: 'microphoneBusy',
    MICROPHONE_ERROR: 'microphoneError',
    RECORDING_FAILED: 'recordingFailed',
    RECORDING_INTERRUPTED: 'recordingInterrupted',
    EMPTY_RECORDING: 'emptyRecording',
    STT_TIMEOUT: 'transcriptionTimeout',
    STT_PROVIDER_FAILED: 'transcriptionFailed',
    STT_PROVIDER_UNAVAILABLE: 'voiceServiceUnavailable',
    STT_RATE_LIMITED: 'transcriptionRateLimited',
    BROWSER_SPEECH_NETWORK: 'browserSpeechNetwork',
    BROWSER_SPEECH_LANGUAGE: 'browserSpeechLanguage',
    BROWSER_SPEECH_FAILED: 'browserSpeechFailed',
    INVALID_TRANSCRIPTION: 'transcriptionFailed',
    UNSUPPORTED_AUDIO_TYPE: 'unsupportedAudioFormat',
    INVALID_AUDIO_FORMAT: 'unsupportedAudioFormat',
    AUDIO_TOO_LARGE: 'audioTooLarge',
    NETWORK_ERROR: 'transcriptionNetworkError',
    INVALID_AUDIO_UPLOAD: 'uploadFailed',
  };
  return t(translationByCode[code] ?? 'uploadFailed');
}
