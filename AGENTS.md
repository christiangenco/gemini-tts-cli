# gemini-tts-cli

CLI for Google Gemini TTS. Supports single-speaker and multi-speaker podcast-style dialogue.

## Environment

Requires `gcloud` CLI authenticated and `.env` with `GOOGLE_CLOUD_PROJECT=genco-38c28`.

## Commands

```bash
gemini-tts-cli speak "Hello world"                                    # TTS, plays via afplay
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

## Dialogue Script Format

Same format as elevenlabs-cli — scripts are interchangeable:

```json
{
  "speakers": {
    "Alice": { "voice": "Kore" },
    "Bob": { "voice": "Charon" }
  },
  "prompt": "Two enthusiastic podcast hosts having a fun, energetic conversation",
  "lines": [
    { "speaker": "Alice", "text": "Welcome back to the show!" },
    { "speaker": "Bob", "text": "Oh yeah? Tell me more!" }
  ]
}
```

## Recommended Podcast Voices

Default pairing: **Kore** (female) + **Iapetus** (male).

| Voice | Gender | Notes |
|-------|--------|-------|
| **Kore** | Female | Clear, warm — default female host |
| **Iapetus** | Male | Natural, expressive — default male co-host |
| **Enceladus** | Male | Deep, rich |
| **Aoede** | Female | Bright, expressive |
| **Leda** | Female | Smooth, conversational |

Run `gemini-tts-cli voices --gemini` for all 30 available voices.

## Models

| Model ID | Speed | Quality |
|----------|-------|---------|
| `gemini-2.5-flash-tts` (default) | Fast | Good |
| `gemini-2.5-flash-lite-tts` | Ultra-fast | Preview |
| `gemini-2.5-pro-tts` | Slower | Best |

## Output Formats

`LINEAR16` (WAV, default), `MP3`, `OGG_OPUS`, `MULAW`, `ALAW`

## Gotchas

- Auto-chunks long scripts (4000-byte API limit per request), stitches output seamlessly
- `prompt` field controls tone/pace/emotion via natural language
