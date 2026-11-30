// Keyless voice input using the browser's built-in speech recognition
// (Chrome/Edge desktop, Chrome on Android). Used when the server has no
// transcription provider configured, so voice works without an API key.

export type BrowserSpeechFailureCode =
  | 'UNSUPPORTED_BROWSER'
  | 'MICROPHONE_PERMISSION_DENIED'
  | 'MICROPHONE_NOT_FOUND'
  | 'BROWSER_SPEECH_NETWORK'
  | 'BROWSER_SPEECH_LANGUAGE'
  | 'BROWSER_SPEECH_FAILED'
  | 'EMPTY_RECORDING';

export class BrowserSpeechFailure extends Error {
  constructor(readonly code: BrowserSpeechFailureCode) {
    super(code);
    this.name = 'BrowserSpeechFailure';
  }
}

export interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly 0: { readonly transcript: string };
}

export interface SpeechRecognitionEventLike {
  readonly results: ArrayLike<SpeechRecognitionResultLike>;
}

export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export type SpeechRecognitionConstructorLike = new () => SpeechRecognitionLike;

const RECOGNITION_LANGUAGES: Record<string, string> = { en: 'en-IN', hi: 'hi-IN', ml: 'ml-IN' };

export function getSpeechRecognition(scope: unknown = globalThis): SpeechRecognitionConstructorLike | undefined {
  const candidate = scope as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown } | undefined;
  return (candidate?.SpeechRecognition ?? candidate?.webkitSpeechRecognition) as SpeechRecognitionConstructorLike | undefined;
}

function failureFor(error: string): BrowserSpeechFailureCode | null {
  switch (error) {
    case 'no-speech':
    case 'aborted':
      return null; // not fatal: keep listening or the user stopped
    case 'not-allowed':
    case 'service-not-allowed':
      return 'MICROPHONE_PERMISSION_DENIED';
    case 'audio-capture':
      return 'MICROPHONE_NOT_FOUND';
    case 'network':
      return 'BROWSER_SPEECH_NETWORK';
    case 'language-not-supported':
      return 'BROWSER_SPEECH_LANGUAGE';
    default:
      return 'BROWSER_SPEECH_FAILED';
  }
}

/**
 * One listening session. Chrome ends recognition after a pause, so the session
 * restarts it until the user stops, joining the text from each segment.
 */
export class BrowserSpeechSession {
  private recognition?: SpeechRecognitionLike;
  private committed = '';
  private segmentFinal = '';
  private segmentInterim = '';
  private stopping = false;
  private cancelled = false;
  private started = false;
  private failure?: BrowserSpeechFailure;
  private resolveStart?: () => void;
  private rejectStart?: (error: Error) => void;
  private resolveStop?: (text: string) => void;
  private rejectStop?: (error: Error) => void;

  constructor(
    private readonly Recognition: SpeechRecognitionConstructorLike | undefined,
    private readonly language: string,
    private readonly onTranscript: (text: string) => void,
    private readonly onFailure: (error: BrowserSpeechFailure) => void,
    // Android Chrome repeats words in continuous mode; listen per phrase there and restart instead.
    private readonly continuous = !/android/i.test(globalThis.navigator?.userAgent ?? '')
  ) {}

  /** Resolves once the browser is listening (after any permission prompt). */
  start(): Promise<void> {
    if (!this.Recognition) return Promise.reject(new BrowserSpeechFailure('UNSUPPORTED_BROWSER'));
    return new Promise<void>((resolve, reject) => {
      this.resolveStart = resolve;
      this.rejectStart = reject;
      this.listen();
    });
  }

  /** Stops listening and resolves with everything heard. */
  stop(): Promise<string> {
    if (this.failure) return Promise.reject(this.failure);
    this.stopping = true;
    return new Promise<string>((resolve, reject) => {
      this.resolveStop = resolve;
      this.rejectStop = reject;
      if (this.recognition) this.recognition.stop();
      else this.finish();
    });
  }

  cancel(): void {
    this.cancelled = true;
    this.stopping = true;
    this.recognition?.abort();
    this.recognition = undefined;
  }

  get text(): string {
    return joinText(this.committed, this.segmentFinal, this.segmentInterim);
  }

  private listen(): void {
    const recognition = new this.Recognition!();
    recognition.lang = RECOGNITION_LANGUAGES[this.language] ?? this.language;
    recognition.continuous = this.continuous;
    recognition.interimResults = true;
    recognition.onstart = () => {
      if (!this.started) {
        this.started = true;
        this.resolveStart?.();
      }
    };
    recognition.onresult = (event) => {
      // In each segment, event.results holds every result since that segment started.
      let final = '';
      let interim = '';
      for (let i = 0; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) final = joinText(final, result[0].transcript);
        else interim = joinText(interim, result[0].transcript);
      }
      this.segmentFinal = final;
      this.segmentInterim = interim;
      if (!this.cancelled) this.onTranscript(this.text);
    };
    recognition.onerror = (event) => {
      const code = failureFor(event.error);
      if (!code || this.cancelled) return;
      this.failure = new BrowserSpeechFailure(code);
    };
    recognition.onend = () => {
      // Keep interim words: a segment can end before Chrome marks them final.
      this.committed = this.text;
      this.segmentFinal = '';
      this.segmentInterim = '';
      if (this.cancelled) return;
      if (this.failure) {
        this.recognition = undefined;
        if (!this.started) this.rejectStart?.(this.failure);
        else if (this.rejectStop) this.rejectStop(this.failure);
        else this.onFailure(this.failure);
        return;
      }
      if (this.stopping) {
        this.recognition = undefined;
        this.finish();
        return;
      }
      this.listen(); // paused speaking: keep listening until the user taps stop
    };
    this.recognition = recognition;
    try {
      recognition.start();
    } catch {
      this.failure = new BrowserSpeechFailure('BROWSER_SPEECH_FAILED');
      this.recognition = undefined;
      if (!this.started) this.rejectStart?.(this.failure);
      else this.onFailure(this.failure);
    }
  }

  private finish(): void {
    const text = this.text.trim();
    if (text) this.resolveStop?.(text);
    else this.rejectStop?.(new BrowserSpeechFailure('EMPTY_RECORDING'));
  }
}

function joinText(...parts: string[]): string {
  return parts.map((part) => part.trim()).filter(Boolean).join(' ');
}
