export interface TranscriptionResponse {
  text: string;
  language: string | null;
}

export interface TranscriptionStatus {
  configured: boolean;
}

export class TranscriptionRequestError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = 'TranscriptionRequestError';
  }
}

type Fetcher = typeof fetch;

export async function fetchTranscriptionStatus(
  apiBase = '/api',
  fetcher: Fetcher = fetch
): Promise<TranscriptionStatus> {
  const response = await fetcher(`${apiBase}/voice/transcribe/status`);
  if (!response.ok) throw new TranscriptionRequestError('STATUS_UNAVAILABLE', 'Speech transcription status could not be checked.');
  const payload: unknown = await response.json();
  if (!payload || typeof payload !== 'object' || !('configured' in payload) || typeof payload.configured !== 'boolean') {
    throw new TranscriptionRequestError('STATUS_UNAVAILABLE', 'Speech transcription status could not be checked.');
  }
  return { configured: payload.configured };
}

export async function uploadAudioForTranscription(
  audio: Blob,
  language: string,
  options: { apiBase?: string; signal?: AbortSignal; fetcher?: Fetcher } = {}
): Promise<TranscriptionResponse> {
  const apiBase = options.apiBase ?? '/api';
  const fetcher = options.fetcher ?? fetch;
  const form = new FormData();
  form.append('audio', audio, `koolikatha-recording.${extensionFor(audio.type)}`);
  form.append('language', language);

  const response = await fetcher(`${apiBase}/voice/transcribe`, {
    method: 'POST',
    body: form,
    signal: options.signal,
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const errorPayload = payload && typeof payload === 'object' ? payload : {};
    const code = 'code' in errorPayload && typeof errorPayload.code === 'string'
      ? errorPayload.code
      : 'STT_PROVIDER_FAILED';
    const message = 'error' in errorPayload && typeof errorPayload.error === 'string'
      ? errorPayload.error
      : 'Speech transcription failed. Please try again.';
    throw new TranscriptionRequestError(code, message);
  }

  if (!payload || typeof payload !== 'object' || !('text' in payload) || typeof payload.text !== 'string') {
    throw new TranscriptionRequestError('INVALID_TRANSCRIPTION', 'The transcription service returned an invalid response.');
  }
  const languageResult = 'language' in payload && typeof payload.language === 'string'
    ? payload.language
    : null;
  return { text: payload.text, language: languageResult };
}

function extensionFor(mimeType: string): string {
  const baseType = mimeType.split(';', 1)[0].toLowerCase();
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
  return extensionByMime[baseType] ?? 'webm';
}
