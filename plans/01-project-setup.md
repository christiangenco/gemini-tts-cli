# Plan 01: Project Setup

## Goal
Initialize the gemini-tts-cli Node.js project with the same structure as elevenlabs-cli.

## Prerequisites
- Enable Cloud Text-to-Speech API on GCP project `genco-38c28`
- Ensure `gcloud auth application-default login` has been run

## Steps

### 1. Enable the API
```bash
gcloud services enable texttospeech.googleapis.com --project=genco-38c28
```

If this fails due to billing or permissions, use agent-chrome to enable it via the GCP console at:
https://console.cloud.google.com/apis/library/texttospeech.googleapis.com?project=genco-38c28

### 2. Initialize project
```bash
cd ~/tools/gemini-tts-cli
npm init -y
```

Edit package.json:
- `"type": "module"`
- `"bin": { "gemini-tts-cli": "./bin/gemini-tts-cli.js" }`
- Dependencies: `commander`, `google-auth-library`
- DevDependencies: `typescript`, `tsx`, `@types/node`

### 3. Create tsconfig.json
Same as elevenlabs-cli — target ES2022, module NodeNext, outDir dist.

### 4. Create scaffolding files
- `bin/gemini-tts-cli.js` — shebang + import `../dist/cli.js`
- `src/cli.ts` — Commander program with subcommands
- `src/config.ts` — Load GCP project ID, get access token via `gcloud auth print-access-token` or google-auth-library ADC
- `.env.example` — `GOOGLE_CLOUD_PROJECT=your-project-id`
- `.env` — `GOOGLE_CLOUD_PROJECT=genco-38c28`
- `.gitignore` — node_modules, dist, .env

### 5. Link globally
```bash
npm run build && npm link
```

## Auth approach

Use `google-auth-library` with Application Default Credentials (ADC):

```typescript
import { GoogleAuth } from "google-auth-library";

const auth = new GoogleAuth({
  scopes: ["https://www.googleapis.com/auth/cloud-platform"],
});
const client = await auth.getClient();
const token = await client.getAccessToken();
```

This picks up credentials from `gcloud auth application-default login` automatically.
No need to manage refresh tokens or client IDs.

## Validation
- `gemini-tts-cli --version` prints version
- `gemini-tts-cli --help` shows commands
