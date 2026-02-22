# Plan 03: dialogue command (multi-speaker)

## Goal
Implement `gemini-tts-cli dialogue` for multi-speaker podcast-style synthesis. This is the key differentiator — Google's Gemini TTS handles multi-speaker natively in one API call.

## API: Two modes

### Mode 1: Freeform (simpler)
The text field contains speaker aliases inline. The model figures out turn-taking.

```json
{
  "input": {
    "text": "Alice: Welcome to the show!\nBob: Great to be here!",
    "prompt": "Two excited podcast hosts having a fun conversation"
  },
  "voice": {
    "languageCode": "en-US",
    "modelName": "gemini-2.5-pro-tts",
    "multiSpeakerVoiceConfig": {
      "speakerVoiceConfigs": [
        { "speakerAlias": "Alice", "speakerId": "Kore" },
        { "speakerAlias": "Bob", "speakerId": "Charon" }
      ]
    }
  },
  "audioConfig": {
    "audioEncoding": "LINEAR16",
    "sampleRateHertz": 24000
  }
}
```

### Mode 2: Structured (turn-based)
Each turn is an explicit object. More control but same endpoint.

```json
{
  "input": {
    "multiSpeakerInput": {
      "turns": [
        { "speakerAlias": "Alice", "text": "Welcome to the show!" },
        { "speakerAlias": "Bob", "text": "Great to be here!" }
      ]
    },
    "prompt": "Two excited podcast hosts"
  },
  ...same voice/audio config...
}
```

## CLI interface

```bash
# From a script file
gemini-tts-cli dialogue --script podcast.json -o episode.wav

# With style prompt override
gemini-tts-cli dialogue --script podcast.json --prompt "Energetic, fun podcast hosts" -o episode.wav

# With model override
gemini-tts-cli dialogue --script podcast.json --model gemini-2.5-pro-tts -o episode.wav

# Quick inline (freeform)
gemini-tts-cli dialogue --text "Alice: Hi!\nBob: Hey!" --voices "Alice=Kore,Bob=Charon" -o test.wav
```

## Script file format (podcast.json)

```json
{
  "speakers": {
    "Alice": { "voice": "Kore" },
    "Bob": { "voice": "Charon" }
  },
  "prompt": "Two enthusiastic podcast hosts. Alice is curious and asks great questions. Bob is knowledgeable and explains things with infectious energy.",
  "lines": [
    { "speaker": "Alice", "text": "Welcome back to Bark Bites!" },
    { "speaker": "Bob", "text": "Today's topic is incredible." }
  ]
}
```

The command converts this to the freeform API format:
- `text` = lines joined as `"Alice: Welcome back...\nBob: Today's topic..."`
- `speakerVoiceConfigs` = derived from `speakers` map

## Implementation

### src/commands/dialogue.ts

1. Read and parse script JSON (from --script file or --text inline)
2. Build freeform text from lines: `{speaker}: {text}\n`
3. Map speakers to voice configs
4. POST to synthesize endpoint with multiSpeakerVoiceConfig
5. Base64-decode response, write to file or play

### Character limit handling
- Freeform text limit: 4,000 bytes per field
- For longer scripts: chunk into segments, generate separately, stitch with ffmpeg
- Each chunk should end/start at natural speaker transitions

## Output
```json
{"ok": true, "data": {"file": "episode.wav", "speakers": 2, "model": "gemini-2.5-pro-tts", "characters": 1234, "duration_estimate": "~60s"}}
```

## Validation
- Short dialogue renders and plays correctly
- Speakers have distinct voices
- Prompt affects delivery style
- Scripts exceeding 4,000 bytes are chunked properly
