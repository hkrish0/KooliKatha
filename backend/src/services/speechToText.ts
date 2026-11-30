export const SUPPORTED_LANGUAGES = ['en', 'hi', 'ml'];
export const DEFAULT_TRANSCRIPTION_MODEL = 'gpt-4o-mini-transcribe';
export type TranscriptionLanguage = 'en' | 'hi' | 'ml';

export interface AudioForTranscription {
  buffer: Buffer;
  mimeType: string;
  language?: TranscriptionLanguage;
}

export interface TranscriptionResult {
  text: string;
  language: string | null;
}

export interface SpeechToTextProvider {
  transcribe(audio: AudioForTranscription): Promise<TranscriptionResult>;
}

export class SpeechToTextError extends Error {
  constructor(
    readonly code: 'STT_TIMEOUT' | 'STT_PROVIDER_FAILED' | 'STT_PROVIDER_UNAVAILABLE',
    message: string
  ) {
    super(message);
    this.name = 'SpeechToTextError';
  }
}

type Fetcher = typeof fetch;

export interface OpenAIWhisperOptions {
  apiKey: string;
  model?: string;
  timeoutMs?: number;
  fetcher?: Fetcher;
}

/** Sends audio only from the backend; the API key is never part of a client response. */
export class OpenAIWhisperProvider implements SpeechToTextProvider {
  private readonly model: string;
  private readonly timeoutMs: number;
  private readonly fetcher: Fetcher;

  constructor(private readonly options: OpenAIWhisperOptions) {
    this.model = options.model || DEFAULT_TRANSCRIPTION_MODEL;
    this.timeoutMs = options.timeoutMs ?? 30_000;
    this.fetcher = options.fetcher ?? fetch;
  }

  async transcribe(audio: AudioForTranscription): Promise<TranscriptionResult> {
    const form = new FormData();
    const file = new Blob([Uint8Array.from(audio.buffer)], { type: audio.mimeType });
    form.append('file', file, getAudioFilename(audio.mimeType));
    form.append('model', this.model);
    // Only whisper-1 supports verbose_json (which reports the detected language);
    // the gpt-4o transcription models accept json only.
    const verbose = this.model === 'whisper-1';
    form.append('response_format', verbose ? 'verbose_json' : 'json');
    // whisper-1 rejects languages outside its supported list (e.g. Malayalam); let it auto-detect those.
    const whisperUnsupported = this.model === 'whisper-1' && audio.language === 'ml';
    if (audio.language && !whisperUnsupported) form.append('language', audio.language);

    const controller = new AbortController();
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      timeout = setTimeout(() => {
        controller.abort();
        reject(new SpeechToTextError('STT_TIMEOUT', 'Speech transcription timed out. Please try again.'));
      }, this.timeoutMs);
    });

    try {
      const providerRequest = (async (): Promise<TranscriptionResult> => {
        const response = await this.fetcher('https://api.openai.com/v1/audio/transcriptions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${this.options.apiKey}` },
          body: form,
          signal: controller.signal,
        });
        if (response.status === 429 || response.status === 401 || response.status === 403) {
          // Out of credit, rate limited or a bad key: the service is unavailable, not the recording.
          throw new SpeechToTextError('STT_PROVIDER_UNAVAILABLE', 'The voice service is temporarily unavailable. Please type your message below.');
        }
        if (!response.ok) {
          // Do not include the provider body: it can contain request details and is not user-safe.
          throw new SpeechToTextError('STT_PROVIDER_FAILED', 'Speech transcription provider failed. Please try again.');
        }

        let payload: unknown;
        try {
          payload = await response.json();
        } catch {
          throw new SpeechToTextError('STT_PROVIDER_FAILED', 'Speech transcription provider returned an invalid response.');
        }

        if (!payload || typeof payload !== 'object' || !('text' in payload) || typeof payload.text !== 'string') {
          throw new SpeechToTextError('STT_PROVIDER_FAILED', 'Speech transcription provider returned an invalid response.');
        }
        const text = payload.text.trim();
        if (!text) {
          throw new SpeechToTextError('STT_PROVIDER_FAILED', 'No speech could be transcribed. Please try recording again.');
        }
        const detectedLanguage = 'language' in payload && typeof payload.language === 'string'
          ? payload.language
          : audio.language ?? null;
        return { text, language: detectedLanguage };
      })();

      return await Promise.race([providerRequest, timeoutPromise]);
    } catch (error) {
      if (error instanceof SpeechToTextError) throw error;
      if (controller.signal.aborted) {
        throw new SpeechToTextError('STT_TIMEOUT', 'Speech transcription timed out. Please try again.');
      }
      throw new SpeechToTextError('STT_PROVIDER_FAILED', 'Speech transcription provider failed. Please try again.');
    } finally {
      if (timeout) clearTimeout(timeout);
    }
  }
}

export function createSpeechToTextProvider(
  env: NodeJS.ProcessEnv = process.env
): SpeechToTextProvider | null {
  if (env.STT_PROVIDER?.trim().toLowerCase() !== 'openai') return null;
  const apiKey = env.OPENAI_API_KEY?.trim();
  if (!apiKey) return null;

  const parsedTimeout = Number.parseInt(env.STT_TIMEOUT_MS ?? '', 10);
  const timeoutMs = Number.isFinite(parsedTimeout) && parsedTimeout > 0
    ? Math.min(parsedTimeout, 120_000)
    : 30_000;

  return new OpenAIWhisperProvider({
    apiKey,
    model: env.OPENAI_TRANSCRIPTION_MODEL?.trim() || DEFAULT_TRANSCRIPTION_MODEL,
    timeoutMs,
  });
}

function getAudioFilename(mimeType: string): string {
  const mime = mimeType.split(';', 1)[0].trim().toLowerCase();
  const extensionByMime: Record<string, string> = {
    'audio/webm': 'webm',
    'audio/mp4': 'mp4',
    'audio/mpeg': 'mp3',
    'audio/mp3': 'mp3',
    'audio/m4a': 'm4a',
    'audio/x-m4a': 'm4a',
    'audio/wav': 'wav',
    'audio/x-wav': 'wav',
  };
  return `recording.${extensionByMime[mime] ?? 'webm'}`;
}
