# KooliKatha – Your Work. Your Wages. Your Voice. 🎤

> A voice-first application that helps daily-wage workers independently record their workdays, working hours, agreed wages, advances and payments through natural voice conversations in Indian languages.

![License](https://img.shields.io/badge/license-GPL--3.0-blue.svg)

## 🎯 Problem

Daily-wage workers often lack formal records of their work and wages. This leads to:
- Disputes over hours worked and wages owed
- No tracking of advances and partial payments
- Dependence on employers for record-keeping
- Financial exploitation due to lack of documentation

## 💡 Solution

KooliKatha provides a **voice-first** interface that lets workers:
- **Speak** to record their work details naturally in English, Hindi or Malayalam
- **Track** workdays, wages, payments, and advances
- **Query** their records by voice ("How much money is pending?")
- **Verify** every record before saving – no silent financial errors

## 👷 User Story & Main Workflow

> **As a daily-wage construction worker paid weekly by a contractor, I want to record each day's work by speaking for a few seconds, so that when I am paid late or short I know exactly how much is still owed to me.**

Suresh works on a building site in Kochi. The contractor (*mestri*) pays at the end of the week, sometimes after deducting an advance. Every evening, Suresh records the day in Malayalam by voice.

| When | Suresh says | KooliKatha records | Still owed |
|---|---|---|---|
| Day 1 | "മിനിഞ്ഞാന്ന് എട്ട് മണിക്കൂർ ജോലി ചെയ്തു, കൂലി എണ്ണൂറ് രൂപ." *(Day before yesterday I worked 8 hours, wage ₹800.)* | Work: 8 h, agreed wage ₹800 | ₹800 |
| Day 2 | "ഇന്നലെ എട്ട് മണിക്കൂർ ജോലി ചെയ്തു, കൂലി എണ്ണൂറ് രൂപ, മുന്നൂറ് രൂപ അഡ്വാൻസ് വാങ്ങി." *(Yesterday 8 hours, ₹800, took ₹300 advance.)* | Work ₹800 + advance ₹300 received | ₹1,300 |
| Day 3 | "ഇന്ന് എട്ട് മണിക്കൂർ ജോലി ചെയ്തു, കൂലി എണ്ണൂറ് രൂപ, അഞ്ഞൂറ് രൂപ കിട്ടി." *(Today 8 hours, ₹800, got ₹500.)* | Work ₹800 + ₹500 received that day | ₹1,600 |
| Payday | "മേസ്തിരി ആയിരം രൂപ തന്നു." *(The contractor gave me ₹1,000.)* | Payment ₹1,000 | ₹600 |
| Any time | "എനിക്ക് എത്ര രൂപ ബാക്കി കിട്ടാനുണ്ട്?" *(How much is still owed to me?)* | Spoken answer: "നിങ്ങൾക്ക് 600 രൂപ കൂലി ഇനിയും കിട്ടാനുണ്ട്." | ₹600 |
| Settled | "ബാക്കി തുക കിട്ടി." *(I got the balance amount.)* | Payment of the ₹600 owed, amount taken from the records and shown for confirmation | ₹0 |

For every entry the app shows what it understood on an editable card (earned that day, received that day, still owed for that day) and saves **only after Suresh confirms**. The balance is calculated by the backend, never by an AI model: *still owed = total earned − total received*, with each advance counted once. Records are marked **self-reported**; they are Suresh's own record, not employer-verified evidence.

The same story works in English and Hindi. **Verify it yourself** against a running backend:

```bash
cd backend && npm run workflow:check      # all three languages; or: npm run workflow:check -- ml
```

The check speaks each sentence of the story into the same API the app uses after transcription (understand → confirm and save → balance → spoken answer) and asserts every number above. It creates three demo workers named "… (workflow check)".

## 🏗️ Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 19 + Vite + TypeScript |
| Styling | Tailwind CSS |
| Backend | Node.js + Express + TypeScript |
| Database | PostgreSQL 16 |
| ORM | Prisma |
| Voice Input | MediaRecorder audio upload + backend STT provider |
| Voice Output | SpeechSynthesis API |
| Containerization | Docker Compose |

## 🚀 Quick Start

### Prerequisites
- Docker and Docker Compose

### Setup

1. **Clone the repository**
   ```bash
   git clone <repo-url>
   cd koolikadha
   ```

2. **Create environment file (optional)**
   ```bash
   cp .env.example .env
   ```

   Every setting has a default, so `docker compose up` also works without a `.env` file.

   **Recommended: set an OpenAI key for reliable voice.** With `STT_PROVIDER=openai` and `OPENAI_API_KEY` in this backend `.env` file (never with a `VITE_` prefix), speech is transcribed on the server. This is the mode used in the demo video.

   **Without a key, voice is best-effort.** The microphone falls back to the browser's built-in speech recognition in English (`en-IN`), Hindi (`hi-IN`) or Malayalam (`ml-IN`), showing the words live as you speak. It works only in Chrome or Edge on desktop and Chrome on Android (not Safari or Firefox), needs an internet connection, and relies on the browser vendor's online speech service, which this app does not control: it can fail with a "speech service could not be reached" error on some networks or browser profiles. If the configured provider becomes unavailable (for example out of credit), the app switches to browser recognition automatically. Typed entry always works, with or without a key.

3. **Start the application**
   ```bash
   docker compose up --build
   ```

   The backend applies the checked in Prisma migration before starting.
   PostgreSQL data is kept in the `postgres-data` Docker volume.

   The default OpenAI model is `gpt-4o-mini-transcribe`. It supports Malayalam and, in our tests, spelled Hindi more accurately than `whisper-1`. `whisper-1` still works (it rejects an explicit Malayalam language hint, so the backend lets it auto-detect Malayalam instead), but OpenAI has published a retirement date of February 26, 2027 for it.

4. **Open in browser**
   - App: [http://localhost:5173](http://localhost:5173) (the only port Docker Compose opens; the app calls the API through `/api`)
   - API health check: [http://localhost:5173/api/health](http://localhost:5173/api/health)

### Deploy (single container, HTTPS)

The root `Dockerfile` builds one image in which the backend serves both the API and the built frontend from the same origin. HTTPS is required for microphone access on phones, which a hosted deployment provides.

On [Render](https://render.com): push this repository to GitHub, choose **New → Blueprint**, select the repository, and enter `OPENAI_API_KEY` when prompted. `render.yaml` creates the web service and a PostgreSQL database; migrations run on start. Transcription is limited to `STT_RATE_LIMIT_PER_10_MIN` requests (default 30) per client per 10 minutes to protect provider credits. On Render's free plan the service sleeps when idle, so the first request after a pause can take about a minute.

### Local Development (without Docker)

1. **Start PostgreSQL** (or use a cloud instance)

2. **Backend**
   ```bash
   cd backend
   cp ../.env.example .env
   # Update DATABASE_URL to point to your PostgreSQL instance
   npm install
   npx prisma migrate deploy
   npm run dev
   ```

3. **Frontend**
   ```bash
   cd frontend
   npm install
   npm run dev
   ```

## 📱 Demo Walkthrough

### 1. First Launch
- Open the app → Enter your name to create a profile
- Select your preferred language (English, हिन्दी or മലയാളം)

### 2. Record Work by Voice or Text
- Tap the large microphone button 🎤
- Allow microphone access, speak, then tap stop. The recording is uploaded to the backend for transcription.
- Play back the audio and review or edit the transcript before extracting work details.
- Say: **"I worked 8 hours today at 500 rupees per day"**
- Or in Hindi: **"आज 8 घंटे काम किया, 500 रुपये मज़दूरी"**
- Or in Malayalam: **"ഇന്ന് എട്ട് മണിക്കൂർ ജോലി ചെയ്തു, കൂലി എണ്ണൂറ് രൂപ"**
- You can include an advance: **"I worked 8 hours for 800 rupees and received 300 rupees as an advance."**
- Review the interpreted details on the confirmation card
- Correct the date, hours, wage, overtime, or advance if needed
- Tap **"Yes, Save"** to record
- The work entry and its advance are saved together; the app then speaks the updated balance

### 3. Record a Payment
- Tap the microphone button 🎤
- Say: **"I received 2000 rupees payment"**
- Or: **"Maine 1000 rupay advance liya"**
- Confirm and save

### 4. Check Your Balance
- Tap the microphone button 🎤
- Say: **"How much money is pending?"**
- Or: **"Kitna paisa baaki hai?"**
- The app will show and speak your outstanding balance

### 5. View Dashboard
- Navigate to the Dashboard tab to see:
  - Total workdays
  - Total earned wages
  - Payments received
  - Outstanding balance

### 6. Manual Entry (Fallback)
- Tap **"Manual Entry"** on the home page
- Fill in work details or payment information using the form

## 🌐 Language Support

| Language | Text parsing tested | UI | Speech-to-text |
|----------|---------------------|----|-----------------|
| English (India) | ✅ | ✅ | OpenAI transcription provider (when configured) |
| Hindi | ✅ (Devanagari) | ✅ | OpenAI transcription provider (when configured) |
| Malayalam | ✅ (number words, joined numbers like ഇരുപത്തിയഞ്ച്) | ✅ | OpenAI provider accepts it; not yet verified with real Malayalam speech |

> Voice recording requires a browser with `getUserMedia` and `MediaRecorder`, plus microphone permission. Microphone access requires HTTPS or localhost. The app uploads audio to its backend and, when `STT_PROVIDER=openai` is set, the backend forwards it to OpenAI for transcription. The backend does not save or log audio bytes. Text entry remains available when no STT provider is configured. Installing the PWA does not provide offline speech recognition. English, Hindi and Malayalam text parsing are covered by automated tests, including spoken number words; mixed English/Hinglish phrases are supported by the same parser. Spoken replies use the device's speech synthesis voices: if a device has no Malayalam voice, the reply is still shown as text.

The PWA manifest and service worker cache the app shell for installation and return visits. Saving and loading records still require a connection to the API.

## 📂 Project Structure

```
koolikadha/
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma          # Database schema
│   │   ├── migrations/             # PostgreSQL migrations
│   │   └── seed.ts                # Demo data
│   ├── src/
│   │   ├── index.ts               # Express entry point
│   │   ├── db.ts                  # Prisma client
│   │   ├── routes/                # API routes
│   │   │   ├── workers.ts
│   │   │   ├── workLogs.ts
│   │   │   ├── payments.ts
│   │   │   ├── dashboard.ts
│   │   │   └── voice.ts
│   │   ├── services/              # Business logic
│   │   │   ├── voiceParser.ts     # Voice text → structured data
│   │   │   └── calculations.ts   # Wage calculations
│   │   └── middleware/            # Express middleware
│   ├── Dockerfile
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── components/            # Reusable UI components
│   │   ├── pages/                 # Page components
│   │   ├── hooks/                 # Custom hooks (voice, API)
│   │   ├── context/               # React contexts
│   │   ├── i18n/                  # Translations
│   │   ├── api/                   # API client
│   │   └── types/                 # TypeScript types
│   ├── Dockerfile
│   └── package.json
├── docker-compose.yml
├── .env.example
└── README.md
```

## 🔑 Key Design Decisions

1. **Voice-first, not voice-only**: Voice is the primary input method, but manual text entry is always available as a fallback.

2. **Text workflow needs no AI key**: The voice parser uses pattern matching and keyword extraction. An STT key is optional and required only for microphone transcription.

3. **Explicit confirmation**: Financial records are NEVER saved without explicit user confirmation.

4. **Self-reported vs Acknowledged**: Records are marked as "Self Reported". The prototype does not offer employer verification, and its records are not legally verified evidence.

5. **Deterministic calculations**: All wage and balance calculations happen server-side using decimal arithmetic.

6. **Provider abstraction**: The backend owns the STT provider and API key. OpenAI (`gpt-4o-mini-transcribe` by default, `whisper-1` supported) is the first cloud provider; the frontend never receives the key.

## 🔒 Security Notes

- No secrets are committed to the repository
- Environment variables are used for all configuration
- Input validation on all API endpoints using Zod
- Uploaded audio is MIME/signature checked, capped at 25 MB, held in memory, and never included in logs
- Configure `OPENAI_API_KEY` only in the backend environment; audio is sent to OpenAI for transcription when enabled
- CORS configured for frontend-backend communication

## 📄 API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/workers` | Create a worker profile |
| GET | `/api/workers/:id` | Get worker details |
| POST | `/api/workers/:id/work-logs` | Add a work record |
| GET | `/api/workers/:id/work-logs` | List work records |
| PUT | `/api/workers/:id/work-logs/:logId` | Update a work record |
| DELETE | `/api/workers/:id/work-logs/:logId` | Delete a work record |
| POST | `/api/workers/:id/payments` | Record a payment |
| GET | `/api/workers/:id/payments` | List payments |
| GET | `/api/workers/:id/dashboard` | Get dashboard summary |
| POST | `/api/voice/parse` | Parse voice text to structured data |
| POST | `/api/voice/query` | Execute a voice query |
| GET | `/api/voice/transcribe/status` | Check whether an STT provider is configured |
| POST | `/api/voice/transcribe` | Transcribe one multipart audio recording |

## 🛠️ Development

### Database Migrations
```bash
cd backend
npx prisma migrate dev --name <migration_name>
```

### Seed Demo Data
```bash
cd backend
npm run db:seed
```

### Run checks
```bash
cd backend
npm test
npm run build
npm run workflow:check   # needs the backend running
cd ../frontend
npm run build
```

## 📜 License

GPL-3.0. See [LICENSE](LICENSE).
