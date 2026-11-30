import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import request from 'supertest';
import { createTranscriptionRouter } from '../src/routes/transcription';
import { createSpeechToTextProvider, OpenAIWhisperProvider } from '../src/services/speechToText';

const sampleAudio = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, ...Buffer.from('test audio bytes')]);

function transcriptionApp(provider: (() => OpenAIWhisperProvider | null) = () => null) {
  const app = express();
  app.use('/api/voice', createTranscriptionRouter(provider));
  return app;
}

test('reports when speech transcription is not configured', async () => {
  const response = await request(transcriptionApp()).get('/api/voice/transcribe/status');

  assert.equal(response.status, 200);
  assert.deepEqual(response.body, { configured: false });
});

test('does not accept audio when no speech provider is configured', async () => {
  const response = await request(transcriptionApp())
    .post('/api/voice/transcribe')
    .field('language', 'en')
    .attach('audio', sampleAudio, { filename: 'recording.webm', contentType: 'audio/webm' });

  assert.equal(response.status, 503);
  assert.equal(response.body.code, 'STT_NOT_CONFIGURED');
  assert.match(response.body.error, /type your message/i);
});

test('does not create a provider when its API key is missing', () => {
  assert.equal(createSpeechToTextProvider({ STT_PROVIDER: 'openai' } as NodeJS.ProcessEnv), null);
  assert.ok(createSpeechToTextProvider({ STT_PROVIDER: 'openai', OPENAI_API_KEY: 'server-key' } as NodeJS.ProcessEnv));
});

test('rejects unsupported uploaded audio MIME types', async () => {
  const provider = new OpenAIWhisperProvider({ apiKey: 'test-key', fetcher: async () => new Response('{}') });
  const response = await request(transcriptionApp(() => provider))
    .post('/api/voice/transcribe')
    .attach('audio', sampleAudio, { filename: 'recording.txt', contentType: 'text/plain' });

  assert.equal(response.status, 415);
  assert.equal(response.body.code, 'UNSUPPORTED_AUDIO_TYPE');
});

test('rejects an audio MIME type that does not match the uploaded file signature', async () => {
  const provider = new OpenAIWhisperProvider({ apiKey: 'test-key', fetcher: async () => new Response('{}') });
  const response = await request(transcriptionApp(() => provider))
    .post('/api/voice/transcribe')
    .attach('audio', Buffer.from('not audio'), { filename: 'recording.webm', contentType: 'audio/webm' });

  assert.equal(response.status, 415);
  assert.equal(response.body.code, 'INVALID_AUDIO_FORMAT');
});

test('returns transcription text and detected language from the provider', async () => {
  const provider = new OpenAIWhisperProvider({
    apiKey: 'test-key',
    fetcher: async () => new Response(JSON.stringify({ text: 'worked for eight hours', language: 'english' }), { status: 200 }),
  });
  const response = await request(transcriptionApp(() => provider))
    .post('/api/voice/transcribe')
    .field('language', 'en')
    .attach('audio', sampleAudio, { filename: 'recording.webm', contentType: 'audio/webm' });

  assert.equal(response.status, 200);
  assert.deepEqual(response.body, { text: 'worked for eight hours', language: 'english' });
});

test('rejects a missing audio file and an unsupported language', async () => {
  const provider = new OpenAIWhisperProvider({ apiKey: 'test-key', fetcher: async () => new Response('{}') });
  const app = transcriptionApp(() => provider);
  const missing = await request(app).post('/api/voice/transcribe').field('language', 'en');
  const invalidLanguage = await request(app)
    .post('/api/voice/transcribe')
    .field('language', 'ta')
    .attach('audio', sampleAudio, { filename: 'recording.webm', contentType: 'audio/webm' });

  assert.equal(missing.status, 400);
  assert.equal(missing.body.code, 'AUDIO_REQUIRED');
  assert.equal(invalidLanguage.status, 400);
  assert.equal(invalidLanguage.body.code, 'INVALID_LANGUAGE');
});

test('rejects audio larger than the configured upload limit', async () => {
  const provider = new OpenAIWhisperProvider({ apiKey: 'test-key', fetcher: async () => new Response('{}') });
  const oversizedAudio = Buffer.alloc(25 * 1024 * 1024 + 1);
  const response = await request(transcriptionApp(() => provider))
    .post('/api/voice/transcribe')
    .attach('audio', oversizedAudio, { filename: 'recording.webm', contentType: 'audio/webm' });

  assert.equal(response.status, 413);
  assert.equal(response.body.code, 'AUDIO_TOO_LARGE');
});

test('returns a sanitized provider failure to audio upload clients', async () => {
  const provider = new OpenAIWhisperProvider({
    apiKey: 'test-key',
    fetcher: async () => new Response('secret provider response', { status: 500 }),
  });
  const response = await request(transcriptionApp(() => provider))
    .post('/api/voice/transcribe')
    .attach('audio', sampleAudio, { filename: 'recording.webm', contentType: 'audio/webm' });

  assert.equal(response.status, 502);
  assert.equal(response.body.code, 'STT_PROVIDER_FAILED');
  assert.doesNotMatch(JSON.stringify(response.body), /secret provider response/);
});

test('returns a gateway timeout when speech transcription exceeds its deadline', async () => {
  const provider = new OpenAIWhisperProvider({
    apiKey: 'test-key',
    timeoutMs: 5,
    fetcher: (_url, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
    }),
  });
  const response = await request(transcriptionApp(() => provider))
    .post('/api/voice/transcribe')
    .attach('audio', sampleAudio, { filename: 'recording.webm', contentType: 'audio/webm' });

  assert.equal(response.status, 504);
  assert.equal(response.body.code, 'STT_TIMEOUT');
});

test('uses the OpenAI transcription API with the server key and audio payload', async () => {
  let capturedUrl = '';
  let capturedHeaders: unknown;
  let capturedBody: unknown;
  const provider = new OpenAIWhisperProvider({
    apiKey: 'server-only-secret',
    model: 'whisper-1',
    fetcher: async (url, init) => {
      capturedUrl = String(url);
      capturedHeaders = init?.headers;
      capturedBody = init?.body;
      return new Response(JSON.stringify({ text: 'काम किया', language: 'hindi' }), { status: 200 });
    },
  });

  const result = await provider.transcribe({ buffer: sampleAudio, mimeType: 'audio/webm', language: 'hi' });
  const form = capturedBody as FormData;

  assert.equal(capturedUrl, 'https://api.openai.com/v1/audio/transcriptions');
  assert.equal(new Headers(capturedHeaders).get('authorization'), 'Bearer server-only-secret');
  assert.equal(form.get('model'), 'whisper-1');
  assert.equal(form.get('response_format'), 'verbose_json');
  assert.equal(form.get('language'), 'hi');
  assert.equal((form.get('file') as File).type, 'audio/webm');
  assert.deepEqual(result, { text: 'काम किया', language: 'hindi' });
});

test('hides provider response details when transcription fails', async () => {
  const provider = new OpenAIWhisperProvider({
    apiKey: 'test-key',
    fetcher: async () => new Response('private provider details', { status: 500 }),
  });

  await assert.rejects(
    () => provider.transcribe({ buffer: sampleAudio, mimeType: 'audio/webm' }),
    (error: Error) => error.message.startsWith('Speech transcription provider failed.') && !error.message.includes('private provider details')
  );
});

test('times out a provider that does not respond', async () => {
  const provider = new OpenAIWhisperProvider({
    apiKey: 'test-key',
    timeoutMs: 5,
    fetcher: (_url, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
    }),
  });

  await assert.rejects(
    () => provider.transcribe({ buffer: sampleAudio, mimeType: 'audio/webm' }),
    (error: Error & { code?: string }) => error.code === 'STT_TIMEOUT'
  );
});

test('applies the provider timeout while reading the transcription response', async () => {
  const provider = new OpenAIWhisperProvider({
    apiKey: 'test-key',
    timeoutMs: 5,
    fetcher: async () => ({ ok: true, json: () => new Promise(() => undefined) } as unknown as Response),
  });

  await assert.rejects(
    () => provider.transcribe({ buffer: sampleAudio, mimeType: 'audio/webm' }),
    (error: Error & { code?: string }) => error.code === 'STT_TIMEOUT'
  );
});

test('accepts Malayalam recordings and passes the language to the provider', async () => {
  let capturedBody: unknown;
  const provider = new OpenAIWhisperProvider({
    apiKey: 'test-key',
    fetcher: async (_url, init) => {
      capturedBody = init?.body;
      return new Response(JSON.stringify({ text: 'എട്ട് മണിക്കൂർ ജോലി ചെയ്തു', language: 'malayalam' }), { status: 200 });
    },
  });
  const response = await request(transcriptionApp(() => provider))
    .post('/api/voice/transcribe')
    .field('language', 'ml')
    .attach('audio', sampleAudio, { filename: 'recording.webm', contentType: 'audio/webm' });

  assert.equal(response.status, 200);
  assert.equal(response.body.text, 'എട്ട് മണിക്കൂർ ജോലി ചെയ്തു');
  assert.equal((capturedBody as FormData).get('language'), 'ml');
});

test('requests plain json from gpt-4o transcription models and reports the requested language', async () => {
  let capturedBody: unknown;
  const provider = new OpenAIWhisperProvider({
    apiKey: 'test-key',
    model: 'gpt-4o-mini-transcribe',
    fetcher: async (_url, init) => {
      capturedBody = init?.body;
      return new Response(JSON.stringify({ text: 'എട്ട് മണിക്കൂർ' }), { status: 200 });
    },
  });

  const result = await provider.transcribe({ buffer: sampleAudio, mimeType: 'audio/webm', language: 'ml' });

  assert.equal((capturedBody as FormData).get('response_format'), 'json');
  assert.deepEqual(result, { text: 'എട്ട് മണിക്കൂർ', language: 'ml' });
});

test('lets whisper-1 auto-detect Malayalam because it rejects the ml language hint', async () => {
  let capturedBody: unknown;
  const provider = new OpenAIWhisperProvider({
    apiKey: 'test-key',
    model: 'whisper-1',
    fetcher: async (_url, init) => {
      capturedBody = init?.body;
      return new Response(JSON.stringify({ text: 'ജോലി', language: 'malayalam' }), { status: 200 });
    },
  });

  await provider.transcribe({ buffer: sampleAudio, mimeType: 'audio/webm', language: 'ml' });

  assert.equal((capturedBody as FormData).get('language'), null);
});

test('rate limits transcription requests per client', async () => {
  const provider = new OpenAIWhisperProvider({
    apiKey: 'test-key',
    fetcher: async () => new Response(JSON.stringify({ text: 'worked' }), { status: 200 }),
  });
  let calls = 0;
  const app = express();
  app.use('/api/voice', createTranscriptionRouter(() => provider, () => ++calls <= 1));
  const send = () => request(app)
    .post('/api/voice/transcribe')
    .attach('audio', sampleAudio, { filename: 'recording.webm', contentType: 'audio/webm' });

  assert.equal((await send()).status, 200);
  const limited = await send();
  assert.equal(limited.status, 429);
  assert.equal(limited.body.code, 'STT_RATE_LIMITED');
});

test('reports an out-of-credit provider as unavailable rather than a failed recording', async () => {
  const provider = new OpenAIWhisperProvider({
    apiKey: 'test-key',
    fetcher: async () => new Response('{"error":{"code":"credit_balance_exhausted"}}', { status: 429 }),
  });
  const response = await request(transcriptionApp(() => provider))
    .post('/api/voice/transcribe')
    .attach('audio', sampleAudio, { filename: 'recording.webm', contentType: 'audio/webm' });

  assert.equal(response.status, 503);
  assert.equal(response.body.code, 'STT_PROVIDER_UNAVAILABLE');
  assert.doesNotMatch(JSON.stringify(response.body), /credit_balance/);
});
