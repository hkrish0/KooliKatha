import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AudioRecordingSession,
  RecorderFailure,
  selectAudioMimeType,
  type MediaDevicesLike,
  type MediaRecorderLike,
  type MediaRecorderConstructorLike,
  type MediaStreamLike,
} from '../src/lib/audioRecorder';

class FakeTrack extends EventTarget {
  stopped = false;
  stop() { this.stopped = true; }
}

class FakeStream implements MediaStreamLike {
  readonly track = new FakeTrack();
  getTracks() { return [this.track]; }
}

class FakeRecorder implements MediaRecorderLike {
  static mimeTypeToSupport = new Set(['audio/webm;codecs=opus']);
  static last: FakeRecorder | undefined;
  state: RecordingState = 'inactive';
  mimeType = 'audio/webm;codecs=opus';
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(_stream: MediaStreamLike, options?: MediaRecorderOptions) {
    this.mimeType = options?.mimeType ?? this.mimeType;
    FakeRecorder.last = this;
  }

  static isTypeSupported(mimeType: string) { return this.mimeTypeToSupport.has(mimeType); }
  start() { this.state = 'recording'; }
  stop() {
    this.state = 'inactive';
    this.ondataavailable?.({ data: new Blob(['recorded audio'], { type: this.mimeType }) });
    this.onstop?.();
  }
}

const recorderConstructor = FakeRecorder as unknown as MediaRecorderConstructorLike;

function devicesFor(stream: FakeStream): MediaDevicesLike {
  return { getUserMedia: async () => stream };
}

test('chooses the first browser-supported audio type accepted by the transcription API', () => {
  const selected = selectAudioMimeType((type) => type === 'audio/mp4');
  assert.equal(selected, 'audio/mp4');
});

test('reports unsupported browsers without asking for microphone access', async () => {
  const session = new AudioRecordingSession(undefined, undefined);
  await assert.rejects(() => session.start(), (error: Error) => error instanceof RecorderFailure && error.code === 'UNSUPPORTED_BROWSER');
});

test('surfaces denied microphone access as a permission error', async () => {
  const devices: MediaDevicesLike = {
    getUserMedia: async () => { throw Object.assign(new Error('denied'), { name: 'NotAllowedError' }); },
  };
  const session = new AudioRecordingSession(devices, recorderConstructor);

  await assert.rejects(() => session.start(), (error: Error) => error instanceof RecorderFailure && error.code === 'MICROPHONE_PERMISSION_DENIED');
});

test('records, returns playable audio, and releases microphone tracks after stop', async () => {
  const stream = new FakeStream();
  const session = new AudioRecordingSession(devicesFor(stream), recorderConstructor);
  await session.start();
  const audio = await session.stop();

  assert.ok(audio);
  assert.equal(audio.type, 'audio/webm;codecs=opus');
  assert.ok(audio.size > 0);
  assert.equal(stream.track.stopped, true);
});

test('cancel discards a recording and releases microphone tracks', async () => {
  const stream = new FakeStream();
  const session = new AudioRecordingSession(devicesFor(stream), recorderConstructor);
  await session.start();
  await session.cancel();

  assert.equal(stream.track.stopped, true);
  await assert.rejects(() => session.stop(), (error: Error) => error instanceof RecorderFailure);
});

test('can start a fresh recording after cancel', async () => {
  const streams = [new FakeStream(), new FakeStream()];
  let streamIndex = 0;
  const devices: MediaDevicesLike = { getUserMedia: async () => streams[streamIndex++] };
  const session = new AudioRecordingSession(devices, recorderConstructor);
  await session.start();
  await session.cancel();
  await session.start();
  const audio = await session.stop();

  assert.ok(audio);
  assert.ok(audio.size > 0);
  assert.equal(streams.every((stream) => stream.track.stopped), true);
});

test('reports a microphone track ending during a recording as interrupted', async () => {
  const stream = new FakeStream();
  let interrupted = false;
  const session = new AudioRecordingSession(devicesFor(stream), recorderConstructor, () => { interrupted = true; });
  await session.start();
  stream.track.dispatchEvent(new Event('ended'));
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(interrupted, true);
  assert.equal(stream.track.stopped, true);
});
