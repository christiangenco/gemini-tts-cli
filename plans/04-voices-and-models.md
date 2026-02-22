# Plan 04: voices and models commands

## Goal
Implement `gemini-tts-cli voices` and `gemini-tts-cli models` for discovery.

## voices command

### API
`GET https://texttospeech.googleapis.com/v1/voices?languageCode=en-US`

Returns list of available voices with metadata (gender, language support, natural sample rate).

### CLI
```bash
gemini-tts-cli voices                    # List all voices
gemini-tts-cli voices --language en-US   # Filter by language
gemini-tts-cli voices --filter "Kore"    # Search by name
```

### Output
```json
{
  "ok": true,
  "data": [
    {
      "name": "Kore",
      "languageCodes": ["en-US"],
      "ssmlGender": "FEMALE",
      "naturalSampleRateHertz": 24000
    }
  ]
}
```

## models command

List the known Gemini TTS models (these aren't discoverable via API, so hardcode):

| Model ID | Description | Speed | Quality |
|----------|-------------|-------|---------|
| `gemini-2.5-flash-tts` | Fast, cost-efficient | Fastest | Good |
| `gemini-2.5-flash-lite-tts` | Ultra-fast preview | Ultra-fast | Preview |
| `gemini-2.5-pro-tts` | Best quality | Slower | Best |

### CLI
```bash
gemini-tts-cli models
```

## Validation
- `gemini-tts-cli voices` returns a populated list
- `gemini-tts-cli models` shows the three known models
