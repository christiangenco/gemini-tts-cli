# gemini-tts-cli

CLI for Google Gemini TTS (Text-to-Speech) via the Cloud Text-to-Speech API. Supports single-speaker and multi-speaker podcast-style dialogue synthesis with natural language style prompts.

## Commands

```bash
gemini-tts-cli speak "Hello world"                                    # Single speaker TTS (plays via afplay)
gemini-tts-cli speak "Hello world" -o output.wav                      # Save to file
gemini-tts-cli speak "Hello world" --voice Charon                     # Specific voice
gemini-tts-cli speak "Hello world" --prompt "Speak warmly, like a podcast host"  # Style control
gemini-tts-cli speak "Hello world" --model gemini-2.5-pro-tts         # Best quality model
gemini-tts-cli speak "Hello world" --format MP3 -o output.mp3         # MP3 output
gemini-tts-cli speak --file input.txt -o output.wav                   # From file
echo "Hello" | gemini-tts-cli speak -o output.wav                     # From stdin

gemini-tts-cli dialogue --script podcast.json -o episode.wav          # Multi-speaker dialogue
gemini-tts-cli dialogue --script podcast.json --prompt "Two excited podcast hosts"
gemini-tts-cli dialogue --script podcast.json --model gemini-2.5-pro-tts -o episode.wav

gemini-tts-cli voices                                                  # List all voices (en-US)
gemini-tts-cli voices --gemini                                         # List only Gemini TTS voices (30 voices)
gemini-tts-cli voices --filter Kore                                    # Search by name
gemini-tts-cli models                                                  # List available models
```

## Generating Podcasts with `dialogue`

The `dialogue` command uses Google's native multi-speaker TTS — all speakers are synthesized in a single API call with natural turn-taking, pacing, and interaction between voices.

### Script format

Same format as elevenlabs-cli — you can reuse scripts between the two:

```json
{
  "speakers": {
    "Alice": { "voice": "Kore" },
    "Bob": { "voice": "Charon" }
  },
  "prompt": "Two enthusiastic podcast hosts having a fun, energetic conversation",
  "lines": [
    {
      "speaker": "Alice",
      "text": "Welcome back to the show! Today we are diving into something truly incredible."
    },
    {
      "speaker": "Bob",
      "text": "Oh yeah? Tell me more — I have been dying to hear about this!"
    }
  ]
}
```

### Auto-chunking

The API has a 4000-byte limit per request. For longer scripts, the CLI automatically:
1. Splits turns into chunks that fit under the limit
2. Synthesizes each chunk separately
3. Stitches the WAV/MP3 files together seamlessly

### Recommended podcast voice pairings

The default podcast pairing is **Kore** (female) + **Iapetus** (male).

| Voice | Gender | Notes |
|-------|--------|-------|
| **Kore** | Female | Clear, warm — default female host |
| **Iapetus** | Male | Natural, expressive — default male co-host |
| **Enceladus** | Male | Deep, rich — alternative male voice |
| **Rasalgethi** | Male | Smooth, conversational |
| **Umbriel** | Male | Calm, grounded |
| **Algieba** | Male | Versatile, moderate tone |
| **Aoede** | Female | Bright, expressive |
| **Leda** | Female | Smooth, conversational |
| **Zephyr** | Female | Light, friendly |

Run `gemini-tts-cli voices --gemini` for all 30 available Gemini voices.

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
├── package.json             # "type": "module", bin field
├── tsconfig.json
├── .env                     # GOOGLE_CLOUD_PROJECT (gitignored)
├── .env.example
├── .gitignore
├── AGENTS.md
└── README.md
```

## Auth

Uses `gcloud auth print-access-token` for authentication. Requires:

```bash
gcloud auth login                    # One-time login
gcloud services enable texttospeech.googleapis.com --project=genco-38c28  # Already done
```

The GCP project ID is set in `.env` as `GOOGLE_CLOUD_PROJECT=genco-38c28`.
The `x-goog-user-project` header is sent on every request for quota attribution.

## API Details

- **Endpoint**: `POST https://texttospeech.googleapis.com/v1/text:synthesize`
- **Single speaker**: `input.text` + `voice.name` (e.g. "Kore")
- **Multi-speaker**: `input.multiSpeakerMarkup.turns` + `voice.multiSpeakerVoiceConfig`
- **Style control**: `input.prompt` — natural language instruction for tone, pace, emotion
- **Byte limit**: 4000 bytes per request (text + prompt combined). Auto-chunked.
- **Output**: base64-encoded audio in response `audioContent` field. WAV includes RIFF headers.

## Models

| Model ID | Speed | Quality | Default |
|----------|-------|---------|---------|
| `gemini-2.5-flash-tts` | Fast | Good | ✅ |
| `gemini-2.5-flash-lite-tts` | Ultra-fast | Preview | |
| `gemini-2.5-pro-tts` | Slower | Best | |

## Output Formats

`LINEAR16` (WAV, default), `MP3`, `OGG_OPUS`, `MULAW`, `ALAW`

## Environment

Requires `gcloud` CLI authenticated and `.env` with `GOOGLE_CLOUD_PROJECT=genco-38c28`.
