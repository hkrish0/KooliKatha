import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchTranscriptionStatus, uploadAudioForTranscription, TranscriptionRequestError } from '../src/api/transcription';

test('reads server transcription availability without exposing provider settings', async () => {
  const status = await fetchTranscriptionStatus('/api', async () => new Response(JSON.stringify({ configured: false })));
  assert.deepEqual(status, { configured: false });
});

test('uploads a recorded Blob as multipart form data and returns a reviewable transcript', async () => {
  let requestUrl = '';
  let requestInit: RequestInit | undefined;
  const audio = new Blob(['audio bytes'], { type: 'audio/webm;codecs=opus' });
  const result = await uploadAudioForTranscription(audio, 'hi', {
    apiBase: '/api',
    fetcher: async (url, init) => {
      requestUrl = String(url);
      requestInit = init;
      return new Response(JSON.stringify({ text: 'काम किया', language: 'hindi' }), { status: 200 });
    },
  });
  const form = requestInit?.body as FormData;

  assert.equal(requestUrl, '/api/voice/transcribe');
  assert.equal(requestInit?.method, 'POST');
  assert.equal(requestInit?.headers, undefined);
  assert.equal(form.get('language'), 'hi');
  assert.equal((form.get('audio') as File).type, 'audio/webm;codecs=opus');
  assert.deepEqual(result, { text: 'काम किया', language: 'hindi' });
});

test('preserves safe server error codes for recording retry UI', async () => {
  await assert.rejects(
    () => uploadAudioForTranscription(new Blob(['audio']), 'en', {
      fetcher: async () => new Response(JSON.stringify({ code: 'STT_NOT_CONFIGURED', error: 'Configure speech transcription.' }), { status: 503 }),
    }),
    (error: Error) => error instanceof TranscriptionRequestError && error.code === 'STT_NOT_CONFIGURED'
  );
});
