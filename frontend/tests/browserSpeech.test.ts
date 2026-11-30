import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BrowserSpeechFailure,
  BrowserSpeechSession,
  getSpeechRecognition,
  type SpeechRecognitionConstructorLike,
  type SpeechRecognitionLike,
} from '../src/lib/browserSpeech';

class FakeRecognition implements SpeechRecognitionLike {
  static instances: FakeRecognition[] = [];
  lang = '';
  continuous = false;
  interimResults = false;
  onstart: (() => void) | null = null;
  onresult: SpeechRecognitionLike['onresult'] = null;
  onerror: SpeechRecognitionLike['onerror'] = null;
  onend: (() => void) | null = null;
  aborted = false;
  constructor() { FakeRecognition.instances.push(this); }
  start() { queueMicrotask(() => this.onstart?.()); }
  stop() { queueMicrotask(() => this.onend?.()); }
  abort() { this.aborted = true; }
  say(...results: [string, boolean][]) {
    this.onresult?.({ results: results.map(([transcript, isFinal]) => ({ isFinal, 0: { transcript } })) });
  }
}

const Recognition = FakeRecognition as unknown as SpeechRecognitionConstructorLike;
const latest = () => FakeRecognition.instances[FakeRecognition.instances.length - 1];

function session(language = 'ml', updates: string[] = [], failures: BrowserSpeechFailure[] = []) {
  FakeRecognition.instances = [];
  return new BrowserSpeechSession(Recognition, language, (text) => updates.push(text), (error) => failures.push(error), true);
}

test('finds the prefixed webkit constructor', () => {
  assert.equal(getSpeechRecognition({ webkitSpeechRecognition: FakeRecognition }), FakeRecognition);
  assert.equal(getSpeechRecognition({}), undefined);
});

test('listens in the selected Indian language and streams interim text', async () => {
  const updates: string[] = [];
  const listening = session('ml', updates);
  await listening.start();

  assert.equal(latest().lang, 'ml-IN');
  assert.equal(latest().interimResults, true);
  latest().say(['ഇന്ന് എട്ട്', false]);
  latest().say(['ഇന്ന് എട്ട് മണിക്കൂർ ജോലി', true]);

  assert.deepEqual(updates, ['ഇന്ന് എട്ട്', 'ഇന്ന് എട്ട് മണിക്കൂർ ജോലി']);
  assert.equal(await listening.stop(), 'ഇന്ന് എട്ട് മണിക്കൂർ ജോലി');
});

test('keeps listening after a pause and joins the segments', async () => {
  const listening = session('hi');
  await listening.start();
  const first = latest();
  first.say(['आज 8 घंटे काम किया', true]);
  first.onerror?.({ error: 'no-speech' });
  first.onend?.(); // Chrome ended the segment after silence

  assert.equal(FakeRecognition.instances.length, 2, 'restarts recognition');
  latest().say(['मजदूरी 800 रुपये', true]);
  assert.equal(await listening.stop(), 'आज 8 घंटे काम किया मजदूरी 800 रुपये');
});

test('keeps words that were still interim when a segment ended', async () => {
  const listening = session('en');
  await listening.start();
  latest().say(['I worked 8 hours', false]);
  assert.equal(await listening.stop(), 'I worked 8 hours');
});

test('rejects an empty session so the UI can ask the worker to speak again', async () => {
  const listening = session('en');
  await listening.start();
  await assert.rejects(listening.stop(), (error) => error instanceof BrowserSpeechFailure && error.code === 'EMPTY_RECORDING');
});

test('reports a denied microphone before listening starts', async () => {
  FakeRecognition.instances = [];
  class DeniedRecognition extends FakeRecognition {
    start() { queueMicrotask(() => { this.onerror?.({ error: 'not-allowed' }); this.onend?.(); }); }
  }
  const listening = new BrowserSpeechSession(DeniedRecognition as unknown as SpeechRecognitionConstructorLike, 'en', () => {}, () => {}, true);
  await assert.rejects(listening.start(), (error) => error instanceof BrowserSpeechFailure && error.code === 'MICROPHONE_PERMISSION_DENIED');
});

test('reports a network failure while listening instead of restarting', async () => {
  const failures: BrowserSpeechFailure[] = [];
  const listening = session('ml', [], failures);
  await listening.start();
  latest().onerror?.({ error: 'network' });
  latest().onend?.();

  assert.equal(FakeRecognition.instances.length, 1);
  assert.equal(failures[0]?.code, 'BROWSER_SPEECH_NETWORK');
});

test('cancel aborts without restarting or reporting text', async () => {
  const updates: string[] = [];
  const listening = session('en', updates);
  await listening.start();
  const recognition = latest();
  listening.cancel();
  recognition.say(['late words', true]);
  recognition.onend?.();

  assert.equal(recognition.aborted, true);
  assert.equal(FakeRecognition.instances.length, 1);
  assert.deepEqual(updates, []);
});

test('fails clearly when the browser has no speech recognition', async () => {
  const listening = new BrowserSpeechSession(undefined, 'en', () => {}, () => {});
  await assert.rejects(listening.start(), (error) => error instanceof BrowserSpeechFailure && error.code === 'UNSUPPORTED_BROWSER');
});
