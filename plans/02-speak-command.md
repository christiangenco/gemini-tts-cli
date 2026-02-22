# Plan 02: speak command (single speaker)

## Goal
Implement `gemini-tts-cli speak "text"` for single-speaker TTS.

## API endpoint

`POST https://texttospeech.googleapis.com/v1/text:synthesize`

### Request body
```json
{
  "input": {
    "text": "Hello world",
    "prompt": "Speak warmly and clearly"
  },
  "voice": {
    "languageCode": "en-US",
    "modelName": "gemini-2.5-flash-tts",
    "voiceConfig": {
      "prebuiltVoiceConfig": {
        "voiceName": "Kore"
      }
    }
  },
  "audioConfig": {
    "audioEncoding": "LINEAR16",
    "sampleRateHertz": 24000
  }
}
```

### Response
```json
{
  "audioContent": "<base64-encoded audio>"
}
```

## CLI interface

```bash
gemini-tts-cli speak "Hello world"                          # Play via afplay
gemini-tts-cli speak "Hello world" -o output.wav            # Save to file
gemini-tts-cli speak --file input.txt -o output.wav         # From file
echo "Hello" | gemini-tts-cli speak -o output.wav           # From stdin
gemini-tts-cli speak "Hello" --voice Kore                   # Specific voice
gemini-tts-cli speak "Hello" --model gemini-2.5-pro-tts     # Specific model
gemini-tts-cli speak "Hello" --prompt "excited podcast host" # Style prompt
gemini-tts-cli speak "Hello" --format MP3                   # Output format
```

## Implementation

### src/commands/speak.ts

1. Read text from arg, --file, or stdin
2. Get access token via google-auth-library ADC
3. POST to synthesize endpoint
4. Base64-decode `audioContent` from response
5. Write to file, pipe to stdout, or play via afplay (like elevenlabs-cli)

### Defaults
- Model: `gemini-2.5-flash-tts`
- Voice: `Kore`
- Format: `LINEAR16` (WAV) at 24kHz
- Language: `en-US`

## Output
Standard JSON envelope for file saves:
```json
{"ok": true, "data": {"file": "output.wav", "voice": "Kore", "model": "gemini-2.5-flash-tts", "characters": 11}}
```

## Validation
- `gemini-tts-cli speak "Hello world"` plays audio
- `gemini-tts-cli speak "Hello world" -o test.wav` creates valid WAV file
