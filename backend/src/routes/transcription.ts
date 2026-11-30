import { Router, Request, Response } from 'express';
import multer, { MulterError } from 'multer';
import { createSpeechToTextProvider, SpeechToTextError, SpeechToTextProvider, SUPPORTED_LANGUAGES } from '../services/speechToText';

export const MAX_AUDIO_FILE_SIZE = 25 * 1024 * 1024;
const ALLOWED_AUDIO_TYPES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/m4a',
  'audio/x-m4a',
  'audio/wav',
  'audio/x-wav',
]);

class UnsupportedAudioTypeError extends Error {}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_AUDIO_FILE_SIZE, files: 1, fields: 1, parts: 2 },
  fileFilter(_req, file, callback) {
    const mimeType = file.mimetype.split(';', 1)[0].trim().toLowerCase();
    if (!ALLOWED_AUDIO_TYPES.has(mimeType)) {
      callback(new UnsupportedAudioTypeError());
      return;
    }
    callback(null, true);
  },
});

// Transcription spends paid provider credits; cap requests per client on a public deployment.
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX = Number.parseInt(process.env.STT_RATE_LIMIT_PER_10_MIN ?? '', 10) || 30;

function createRateLimiter(max = RATE_LIMIT_MAX, windowMs = RATE_LIMIT_WINDOW_MS) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (key: string): boolean => {
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      if (hits.size > 10_000) hits.clear();
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return true;
    }
    entry.count += 1;
    return entry.count <= max;
  };
}

const NO_PROVIDER_MESSAGE = 'Speech transcription is not configured on this server. Ask the administrator to configure a speech provider, or type your message below.';

export function createTranscriptionRouter(
  resolveProvider: () => SpeechToTextProvider | null = createSpeechToTextProvider,
  allowRequest: (clientKey: string) => boolean = createRateLimiter()
): Router {
  const router = Router();

  router.get('/transcribe/status', (_req, res) => {
    res.json({ configured: !!resolveProvider() });
  });

  router.post('/transcribe', (req: Request, res: Response) => {
    const provider = resolveProvider();
    if (!provider) {
      res.status(503).json({ code: 'STT_NOT_CONFIGURED', error: NO_PROVIDER_MESSAGE });
      return;
    }
    if (!allowRequest(req.ip ?? 'unknown')) {
      res.status(429).json({ code: 'STT_RATE_LIMITED', error: 'Too many recordings in a short time. Please wait a few minutes, or type your message below.' });
      return;
    }

    upload.single('audio')(req, res, async (uploadError?: unknown) => {
      if (uploadError) {
        respondToUploadError(res, uploadError);
        return;
      }

      if (!req.file || req.file.size === 0) {
        res.status(400).json({ code: 'AUDIO_REQUIRED', error: 'Record a short audio message before sending it.' });
        return;
      }

      if (!hasAudioSignature(req.file.buffer, req.file.mimetype)) {
        res.status(415).json({ code: 'INVALID_AUDIO_FORMAT', error: 'The uploaded file is not a supported audio recording. Please record again.' });
        return;
      }

      const language = req.body?.language;
      if (language !== undefined && !SUPPORTED_LANGUAGES.includes(language)) {
        res.status(400).json({ code: 'INVALID_LANGUAGE', error: 'Choose English, Hindi or Malayalam before recording.' });
        return;
      }

      try {
        const result = await provider.transcribe({
          buffer: req.file.buffer,
          mimeType: req.file.mimetype,
          language,
        });
        res.json(result);
      } catch (error) {
        if (error instanceof SpeechToTextError) {
          const status = error.code === 'STT_TIMEOUT' ? 504 : error.code === 'STT_PROVIDER_UNAVAILABLE' ? 503 : 502;
          res.status(status).json({ code: error.code, error: error.message });
          return;
        }
        // Provider exceptions may contain request details; never log them or audio buffers.
        res.status(502).json({
          code: 'STT_PROVIDER_FAILED',
          error: 'Speech transcription provider failed. Please try again.',
        });
      }
    });
  });

  return router;
}

function respondToUploadError(res: Response, error: unknown): void {
  if (error instanceof UnsupportedAudioTypeError) {
    res.status(415).json({ code: 'UNSUPPORTED_AUDIO_TYPE', error: 'This audio format is not supported. Try recording again in your browser.' });
    return;
  }
  if (error instanceof MulterError && error.code === 'LIMIT_FILE_SIZE') {
    res.status(413).json({ code: 'AUDIO_TOO_LARGE', error: 'This recording is too large. Record a shorter message and try again.' });
    return;
  }
  res.status(400).json({ code: 'INVALID_AUDIO_UPLOAD', error: 'The audio could not be uploaded. Please record again.' });
}

function hasAudioSignature(buffer: Buffer, mimeType: string): boolean {
  const mime = mimeType.split(';', 1)[0].trim().toLowerCase();
  if (mime === 'audio/webm') return buffer.length >= 4 && buffer.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
  if (mime === 'audio/mp4' || mime === 'audio/m4a' || mime === 'audio/x-m4a') {
    return buffer.length >= 8 && buffer.toString('ascii', 4, 8) === 'ftyp';
  }
  if (mime === 'audio/wav' || mime === 'audio/x-wav') {
    return buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WAVE';
  }
  if (mime === 'audio/mpeg' || mime === 'audio/mp3') {
    const hasId3Header = buffer.length >= 3 && buffer.toString('ascii', 0, 3) === 'ID3';
    const hasMpegFrameSync = buffer.length >= 2 && buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0;
    return hasId3Header || hasMpegFrameSync;
  }
  return false;
}
