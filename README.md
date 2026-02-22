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
