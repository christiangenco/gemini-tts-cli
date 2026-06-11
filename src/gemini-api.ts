import { readFileSync, writeFileSync, unlinkSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { execFileSync } from "child_process";
import type { SynthesizeRequest, VoiceInfo } from "./api.js";

/**
 * Fallback synthesis path via the Gemini Developer API
 * (generativelanguage.googleapis.com, API-key auth). Same models and voices
 * as the Cloud TTS endpoint, but the API returns raw s16le 24kHz mono PCM,
 * so output formats are produced locally (WAV header or ffmpeg).
 */

const API_BASE = "https://generativelanguage.googleapis.com/v1beta";
const PCM_SAMPLE_RATE = 24000;
const RETRY_DELAYS_MS = [20_000, 40_000, 60_000];
// Per-attempt wall-clock cap — preview models occasionally hang a request
// indefinitely; abort and let the retry loop take another swing.
const REQUEST_TIMEOUT_MS = 600_000;

// Cloud TTS model id → Gemini API model id. Other ids pass through as-is
// (e.g. gemini-3.1-flash-tts-preview, or already-mapped preview ids).
const MODEL_MAP: Record<string, string> = {
  "gemini-2.5-flash-tts": "gemini-2.5-flash-preview-tts",
  "gemini-2.5-pro-tts": "gemini-2.5-pro-preview-tts",
  "gemini-2.5-flash-lite-tts": "gemini-2.5-flash-preview-tts",
};

const warnedModels = new Set<string>();

function mapModel(model: string): string {
  const mapped = MODEL_MAP[model];
  if (!mapped) return model;
  if (model === "gemini-2.5-flash-lite-tts" && !warnedModels.has(model)) {
    warnedModels.add(model);
    process.stderr.write(
      "gemini-2.5-flash-lite-tts has no Gemini API equivalent — using gemini-2.5-flash-preview-tts\n"
    );
  }
  return mapped;
}

/**
 * The Gemini API has no separate prompt/multiSpeakerMarkup fields — style
 * instructions and speaker turns are folded into the text itself.
 */
function buildText(input: SynthesizeRequest["input"]): string {
  if (input.multiSpeakerMarkup) {
    const turns = input.multiSpeakerMarkup.turns;
    const speakers = [...new Set(turns.map((t) => t.speaker))];
    const transcript = turns
      .map((t) => `${t.speaker}: ${t.text}`)
      .join("\n");
    const lead = input.prompt ? `${input.prompt}\n\n` : "";
    return `${lead}TTS the following conversation between ${speakers.join(" and ")}:\n${transcript}`;
  }
  if (input.prompt) {
    return `${input.prompt}\n\nTTS the following:\n${input.text}`;
  }
  return input.text || "";
}

function buildSpeechConfig(voice: SynthesizeRequest["voice"]) {
  if (voice.multiSpeakerVoiceConfig) {
    return {
      multiSpeakerVoiceConfig: {
        speakerVoiceConfigs:
          voice.multiSpeakerVoiceConfig.speakerVoiceConfigs.map((c) => ({
            speaker: c.speakerAlias,
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: c.speakerId },
            },
          })),
      },
    };
  }
  return {
    voiceConfig: { prebuiltVoiceConfig: { voiceName: voice.name } },
  };
}

interface GenerateContentResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ inlineData?: { data?: string } }> };
    finishReason?: string;
  }>;
}

async function generatePcm(
  model: string,
  body: unknown,
  apiKey: string
): Promise<Buffer> {
  let lastError = "";

  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    try {
      const res = await fetch(
        `${API_BASE}/models/${model}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        }
      );

      if (!res.ok) {
        const text = await res.text().catch(() => res.statusText);
        throw new Error(`HTTP ${res.status}: ${text.slice(0, 300)}`);
      }

      const data = (await res.json()) as GenerateContentResponse;
      const candidate = data.candidates?.[0];
      const parts = candidate?.content?.parts || [];
      const pcm = Buffer.concat(
        parts
          .filter((p) => p.inlineData?.data)
          .map((p) => Buffer.from(p.inlineData!.data!, "base64"))
      );

      if (pcm.length === 0) {
        throw new Error(
          `no audio in response: ${JSON.stringify(data).slice(0, 300)}`
        );
      }
      if (candidate?.finishReason && candidate.finishReason !== "STOP") {
        throw new Error(`finishReason=${candidate.finishReason}`);
      }

      return pcm;
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
      if (attempt === RETRY_DELAYS_MS.length) break;
      const wait = RETRY_DELAYS_MS[attempt];
      process.stderr.write(
        `  Gemini API error, retrying in ${wait / 1000}s: ${lastError}\n`
      );
      await new Promise((r) => setTimeout(r, wait));
    }
  }

  throw new Error(
    `Gemini API failed after ${RETRY_DELAYS_MS.length + 1} attempts: ${lastError}`
  );
}

function pcmToWav(pcm: Buffer, sampleRate: number): Buffer {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16); // fmt chunk size
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28); // byte rate (16-bit mono)
  header.writeUInt16LE(2, 32); // block align
  header.writeUInt16LE(16, 34); // bits per sample
  header.write("data", 36, "ascii");
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

const FFMPEG_CODECS: Record<string, { args: string[]; ext: string }> = {
  LINEAR16: { args: ["-c:a", "pcm_s16le"], ext: "wav" },
  MP3: { args: ["-c:a", "libmp3lame", "-q:a", "3"], ext: "mp3" },
  OGG_OPUS: { args: ["-c:a", "libopus"], ext: "ogg" },
  MULAW: { args: ["-c:a", "pcm_mulaw"], ext: "wav" },
  ALAW: { args: ["-c:a", "pcm_alaw"], ext: "wav" },
};

let tmpCounter = 0;

function convertPcm(pcm: Buffer, format: string, sampleRate: number): Buffer {
  const codec = FFMPEG_CODECS[format];
  if (!codec) {
    throw new Error(
      `Unsupported format "${format}" in GEMINI_API_KEY mode. Supported: ${Object.keys(FFMPEG_CODECS).join(", ")}`
    );
  }

  const id = `${process.pid}-${tmpCounter++}`;
  const inFile = join(tmpdir(), `gemini-api-pcm-${id}.raw`);
  const outFile = join(tmpdir(), `gemini-api-out-${id}.${codec.ext}`);

  try {
    writeFileSync(inFile, pcm);
    execFileSync(
      "ffmpeg",
      [
        "-y",
        "-f", "s16le",
        "-ar", String(PCM_SAMPLE_RATE),
        "-ac", "1",
        "-i", inFile,
        ...codec.args,
        "-ar", String(sampleRate),
        outFile,
      ],
      { stdio: ["ignore", "ignore", "pipe"] }
    );
    return readFileSync(outFile);
  } finally {
    for (const f of [inFile, outFile]) {
      try {
        unlinkSync(f);
      } catch {
        // ignore
      }
    }
  }
}

export async function synthesizeViaGeminiApi(
  request: SynthesizeRequest,
  apiKey: string
): Promise<Buffer> {
  const model = mapModel(request.voice.modelName);
  const body = {
    contents: [{ parts: [{ text: buildText(request.input) }] }],
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig: buildSpeechConfig(request.voice),
    },
  };

  const pcm = await generatePcm(model, body, apiKey);

  const format = request.audioConfig.audioEncoding;
  const sampleRate = request.audioConfig.sampleRateHertz || PCM_SAMPLE_RATE;
  if (format === "LINEAR16" && sampleRate === PCM_SAMPLE_RATE) {
    return pcmToWav(pcm, PCM_SAMPLE_RATE);
  }
  return convertPcm(pcm, format, sampleRate);
}

// The Gemini API has no voice-listing endpoint; these are the 30 documented
// prebuilt Gemini TTS voices (same set the Cloud TTS endpoint reports).
const GEMINI_VOICES: Array<{ name: string; gender: string }> = [
  { name: "Achernar", gender: "FEMALE" },
  { name: "Achird", gender: "MALE" },
  { name: "Algenib", gender: "MALE" },
  { name: "Algieba", gender: "MALE" },
  { name: "Alnilam", gender: "MALE" },
  { name: "Aoede", gender: "FEMALE" },
  { name: "Autonoe", gender: "FEMALE" },
  { name: "Callirrhoe", gender: "FEMALE" },
  { name: "Charon", gender: "MALE" },
  { name: "Despina", gender: "FEMALE" },
  { name: "Enceladus", gender: "MALE" },
  { name: "Erinome", gender: "FEMALE" },
  { name: "Fenrir", gender: "MALE" },
  { name: "Gacrux", gender: "FEMALE" },
  { name: "Iapetus", gender: "MALE" },
  { name: "Kore", gender: "FEMALE" },
  { name: "Laomedeia", gender: "FEMALE" },
  { name: "Leda", gender: "FEMALE" },
  { name: "Orus", gender: "MALE" },
  { name: "Puck", gender: "MALE" },
  { name: "Pulcherrima", gender: "FEMALE" },
  { name: "Rasalgethi", gender: "MALE" },
  { name: "Sadachbia", gender: "MALE" },
  { name: "Sadaltager", gender: "MALE" },
  { name: "Schedar", gender: "MALE" },
  { name: "Sulafat", gender: "FEMALE" },
  { name: "Umbriel", gender: "MALE" },
  { name: "Vindemiatrix", gender: "FEMALE" },
  { name: "Zephyr", gender: "FEMALE" },
  { name: "Zubenelgenubi", gender: "MALE" },
];

export function listGeminiVoices(): VoiceInfo[] {
  return GEMINI_VOICES.map((v) => ({
    name: v.name,
    languageCodes: ["en-US"],
    ssmlGender: v.gender,
    naturalSampleRateHertz: PCM_SAMPLE_RATE,
  }));
}
