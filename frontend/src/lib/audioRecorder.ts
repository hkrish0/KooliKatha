export type RecorderFailureCode =
  | 'UNSUPPORTED_BROWSER'
  | 'UNSUPPORTED_AUDIO_FORMAT'
  | 'MICROPHONE_PERMISSION_DENIED'
  | 'MICROPHONE_NOT_FOUND'
  | 'MICROPHONE_BUSY'
  | 'MICROPHONE_ERROR'
  | 'RECORDING_FAILED'
  | 'RECORDING_INTERRUPTED'
  | 'EMPTY_RECORDING'
  | 'CANCELLED';

export class RecorderFailure extends Error {
  constructor(readonly code: RecorderFailureCode) {
    super(code);
    this.name = 'RecorderFailure';
  }
}

export interface AudioTrackLike extends EventTarget {
  stop(): void;
}

export interface MediaStreamLike {
  getTracks(): AudioTrackLike[];
}

export interface MediaDevicesLike {
  getUserMedia(constraints: { audio: true }): Promise<MediaStreamLike>;
}

export interface MediaRecorderLike {
  readonly state: RecordingState;
  readonly mimeType: string;
  ondataavailable: ((event: { data: Blob }) => void) | null;
  onstop: (() => void) | null;
  onerror: (() => void) | null;
  start(): void;
  stop(): void;
}

export interface MediaRecorderConstructorLike {
  new (stream: MediaStreamLike, options?: MediaRecorderOptions): MediaRecorderLike;
  isTypeSupported?: (mimeType: string) => boolean;
}

const RECORDING_MIME_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/m4a',
  'audio/x-m4a',
  'audio/wav',
  'audio/x-wav',
];

const ACCEPTED_MIME_TYPES = new Set(RECORDING_MIME_TYPES.map((type) => type.split(';', 1)[0]));

export function selectAudioMimeType(isSupported: (mimeType: string) => boolean): string | undefined {
  return RECORDING_MIME_TYPES.find(isSupported);
}

export function getRecorderFailureCode(error: unknown): RecorderFailureCode {
  if (error instanceof RecorderFailure) return error.code;
  const name = error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'MICROPHONE_PERMISSION_DENIED';
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return 'MICROPHONE_NOT_FOUND';
  if (name === 'NotReadableError' || name === 'TrackStartError') return 'MICROPHONE_BUSY';
  return 'MICROPHONE_ERROR';
}

/** Owns a single getUserMedia/MediaRecorder session and releases every acquired track. */
export class AudioRecordingSession {
  private stream?: MediaStreamLike;
  private recorder?: MediaRecorderLike;
  private chunks: Blob[] = [];
  private completion?: Promise<Blob | null>;
  private resolveCompletion?: (blob: Blob | null) => void;
  private rejectCompletion?: (error: Error) => void;
  private requestId = 0;
  private cancelled = false;
  private interrupted = false;
  private stopping = false;
  private trackEndedHandler = () => this.handleTrackEnded();

  constructor(
    private readonly mediaDevices?: MediaDevicesLike,
    private readonly Recorder?: MediaRecorderConstructorLike,
    private readonly onInterrupted?: () => void
  ) {}

  async start(): Promise<void> {
    if (!this.mediaDevices?.getUserMedia || !this.Recorder) {
      throw new RecorderFailure('UNSUPPORTED_BROWSER');
    }

    const requestId = ++this.requestId;
    this.cancelled = false;
    let stream: MediaStreamLike;
    try {
      stream = await this.mediaDevices.getUserMedia({ audio: true });
    } catch (error) {
      throw new RecorderFailure(getRecorderFailureCode(error));
    }

    if (requestId !== this.requestId || this.cancelled) {
      stopTracks(stream);
      throw new RecorderFailure('CANCELLED');
    }
    this.stream = stream;

    try {
      const mimeType = this.Recorder.isTypeSupported
        ? selectAudioMimeType(this.Recorder.isTypeSupported.bind(this.Recorder))
        : undefined;
      const recorder = mimeType
        ? new this.Recorder(stream, { mimeType })
        : new this.Recorder(stream);
      const actualMime = (recorder.mimeType || mimeType || 'audio/webm').split(';', 1)[0].toLowerCase();
      if (!ACCEPTED_MIME_TYPES.has(actualMime)) {
        throw new RecorderFailure('UNSUPPORTED_AUDIO_FORMAT');
      }

      this.recorder = recorder;
      this.chunks = [];
      this.interrupted = false;
      this.stopping = false;
      this.completion = new Promise<Blob | null>((resolve, reject) => {
        this.resolveCompletion = resolve;
        this.rejectCompletion = reject;
      });
      // Track interruption can finish before the UI requests stop(); prevent an unhandled rejection.
      void this.completion.catch(() => null);

      for (const track of stream.getTracks()) {
        track.addEventListener('ended', this.trackEndedHandler, { once: true });
      }
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) this.chunks.push(event.data);
      };
      recorder.onerror = () => this.fail(new RecorderFailure('RECORDING_FAILED'));
      recorder.onstop = () => this.finish();
      recorder.start();
    } catch (error) {
      this.releaseMicrophone();
      if (error instanceof RecorderFailure) throw error;
      throw new RecorderFailure('RECORDING_FAILED');
    }
  }

  stop(): Promise<Blob | null> {
    if (!this.recorder || this.recorder.state !== 'recording' || !this.completion) {
      return Promise.reject(new RecorderFailure('RECORDING_FAILED'));
    }
    const completion = this.completion;
    this.stopping = true;
    try {
      this.recorder.stop();
    } catch {
      this.fail(new RecorderFailure('RECORDING_FAILED'));
    }
    return completion;
  }

  async cancel(): Promise<void> {
    this.cancelled = true;
    ++this.requestId;
    const recorder = this.recorder;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
        await this.completion?.catch(() => null);
      } catch {
        this.releaseMicrophone();
      }
      return;
    }
    this.releaseMicrophone();
  }

  private handleTrackEnded(): void {
    if (this.stopping || this.cancelled || !this.recorder || this.recorder.state !== 'recording') return;
    this.interrupted = true;
    this.stopping = true;
    this.onInterrupted?.();
    try {
      this.recorder.stop();
    } catch {
      this.fail(new RecorderFailure('RECORDING_INTERRUPTED'));
    }
  }

  private finish(): void {
    this.releaseMicrophone();
    this.recorder = undefined;
    if (this.cancelled) {
      this.resolveCompletion?.(null);
    } else if (this.interrupted) {
      this.rejectCompletion?.(new RecorderFailure('RECORDING_INTERRUPTED'));
    } else {
      const mimeType = this.chunks[0]?.type || 'audio/webm';
      const audio = new Blob(this.chunks, { type: mimeType });
      if (audio.size === 0) this.rejectCompletion?.(new RecorderFailure('EMPTY_RECORDING'));
      else this.resolveCompletion?.(audio);
    }
    this.clearCompletion();
  }

  private fail(error: RecorderFailure): void {
    this.releaseMicrophone();
    this.recorder = undefined;
    this.rejectCompletion?.(error);
    this.clearCompletion();
  }

  private clearCompletion(): void {
    this.completion = undefined;
    this.resolveCompletion = undefined;
    this.rejectCompletion = undefined;
  }

  private releaseMicrophone(): void {
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.removeEventListener('ended', this.trackEndedHandler);
      }
      stopTracks(this.stream);
      this.stream = undefined;
    }
  }
}

function stopTracks(stream: MediaStreamLike): void {
  for (const track of stream.getTracks()) track.stop();
}
