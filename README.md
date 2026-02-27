# gemini-tts-cli

CLI for Google Gemini TTS — single-speaker and multi-speaker podcast-style text-to-speech.

## Setup

```bash
npm install
npm run build
npm link

# Auth
gcloud auth login
gcloud services enable texttospeech.googleapis.com --project=YOUR_PROJECT

# Config
cp .env.example .env
# Edit .env with your GCP project ID
```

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
│   ├── config.ts            # gcloud auth, project ID from .env
│   ├── api.ts               # Shared API client (synthesize, listVoices)
│   └── commands/
│       ├── speak.ts         # Single-speaker TTS with auto-chunking
│       ├── dialogue.ts      # Multi-speaker dialogue with auto-chunking
│       ├── voices.ts        # List available voices from API
│       └── models.ts        # List known Gemini TTS models
```

## Auth

Uses `gcloud auth print-access-token` for authentication. Requires:

```bash
gcloud auth login                    # One-time login
gcloud services enable texttospeech.googleapis.com --project=genco-38c28
```

The GCP project ID is set in `.env` as `GOOGLE_CLOUD_PROJECT=genco-38c28`.
The `x-goog-user-project` header is sent on every request for quota attribution.

## API Details

- **Endpoint**: `POST https://texttospeech.googleapis.com/v1/text:synthesize`
- **Single speaker**: `input.text` + `voice.name` (e.g. "Kore")
- **Multi-speaker**: `input.multiSpeakerMarkup.turns` + `voice.multiSpeakerVoiceConfig`
- **Style control**: `input.prompt` — natural language instruction for tone, pace, emotion
- **Byte limit**: 4000 bytes per request (text + prompt combined). Auto-chunked.
- **Output**: base64-encoded audio in response `audioContent` field
