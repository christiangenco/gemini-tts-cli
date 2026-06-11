# gemini-tts-cli

CLI for Google Gemini TTS — single-speaker and multi-speaker podcast-style text-to-speech.

## Setup

```bash
npm install
npm run build
npm link

# Config
cp .env.example .env

# Auth option A: gcloud (Cloud TTS endpoint, preferred)
gcloud auth login
gcloud services enable texttospeech.googleapis.com --project=YOUR_PROJECT
# ...and set GOOGLE_CLOUD_PROJECT in .env

# Auth option B: Gemini API key (no gcloud needed)
# Get a key at https://aistudio.google.com/apikey and set GEMINI_API_KEY in .env
```

Either auth option alone is enough. With both configured, gcloud is preferred
and the CLI falls back to the API key automatically when gcloud auth is
unavailable (e.g. expired refresh token).

## Usage

```bash
# Single speaker
gemini-tts-cli speak "Hello world"
gemini-tts-cli speak "Hello world" -o output.wav
gemini-tts-cli speak "Hello" --voice Charon --model gemini-2.5-pro-tts

# Multi-speaker dialogue
gemini-tts-cli dialogue --script podcast.json -o episode.wav

# Discovery
gemini-tts-cli voices --gemini
gemini-tts-cli models
```

See [AGENTS.md](AGENTS.md) for full documentation.

## Architecture

```
gemini-tts-cli/
├── bin/gemini-tts-cli.js    # #!/usr/bin/env node → import "../dist/cli.js"
├── src/
│   ├── cli.ts               # Commander program definition
│   ├── config.ts            # Auth mode resolution (gcloud vs API key), .env
│   ├── api.ts               # Shared API client (synthesize, listVoices)
│   ├── gemini-api.ts        # Gemini Developer API fallback (API-key auth)
│   └── commands/
│       ├── speak.ts         # Single-speaker TTS with auto-chunking
│       ├── dialogue.ts      # Multi-speaker dialogue with auto-chunking
│       ├── voices.ts        # List available voices from API
│       └── models.ts        # List known Gemini TTS models
```

## Auth

Two interchangeable paths, resolved once per invocation:

1. **gcloud (preferred)** — `gcloud auth print-access-token` against the Cloud
   TTS endpoint. Requires `GOOGLE_CLOUD_PROJECT` in `.env` and:

   ```bash
   gcloud auth login                    # One-time login
   gcloud services enable texttospeech.googleapis.com --project=genco-38c28
   ```

   The `x-goog-user-project` header is sent on every request for quota attribution.

2. **GEMINI_API_KEY (fallback)** — plain API-key auth against the Gemini
   Developer API. Used automatically when gcloud auth is unavailable (a notice
   is printed to stderr). Set `GEMINI_TTS_AUTH=gcloud|api-key` to force a path.

## API Details

### Cloud TTS endpoint (gcloud auth)

- **Endpoint**: `POST https://texttospeech.googleapis.com/v1/text:synthesize`
- **Single speaker**: `input.text` + `voice.name` (e.g. "Kore")
- **Multi-speaker**: `input.multiSpeakerMarkup.turns` + `voice.multiSpeakerVoiceConfig`
- **Style control**: `input.prompt` — natural language instruction for tone, pace, emotion
- **Byte limit**: 4000 bytes per request (text + prompt combined). Auto-chunked.
- **Output**: base64-encoded audio in response `audioContent` field

### Gemini Developer API endpoint (API-key auth)

- **Endpoint**: `POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`
- **Models**: cloud ids map automatically — `gemini-2.5-flash-tts` →
  `gemini-2.5-flash-preview-tts`, `gemini-2.5-pro-tts` → `gemini-2.5-pro-preview-tts`
  (no flash-lite equivalent; `gemini-3.1-flash-tts-preview` also available).
  Other ids pass through unchanged.
- **Request**: text in `contents` (style prompt and speaker turns folded into
  the text), voices in `generationConfig.speechConfig`
- **Output**: base64 s16le 24kHz mono PCM in `inlineData` parts — wrapped into
  WAV locally, or converted with ffmpeg for MP3/OGG_OPUS/MULAW/ALAW or
  non-24kHz sample rates
- **Retries**: 4 attempts with 20/40/60s backoff (preview models throw
  occasional 429/503/network errors)
- `--language` is ignored on this path (the model auto-detects), and `voices`
  returns the documented set of 30 Gemini voices (no listing endpoint)
