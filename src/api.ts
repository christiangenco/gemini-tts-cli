import {
  getAccessToken,
  getAuthMode,
  getGeminiApiKey,
  getProject,
} from "./config.js";
import { listGeminiVoices, synthesizeViaGeminiApi } from "./gemini-api.js";

const API_BASE = "https://texttospeech.googleapis.com/v1";

export interface SynthesizeRequest {
  input: {
    text?: string;
    ssml?: string;
    multiSpeakerMarkup?: {
      turns: Array<{ speaker: string; text: string }>;
    };
    prompt?: string;
  };
  voice: {
    languageCode: string;
    name?: string;
    modelName: string;
    multiSpeakerVoiceConfig?: {
      speakerVoiceConfigs: Array<{
        speakerAlias: string;
        speakerId: string;
      }>;
    };
  };
  audioConfig: {
    audioEncoding: string;
    sampleRateHertz?: number;
  };
}

export interface SynthesizeResponse {
  audioContent: string; // base64
  timepoints?: Array<unknown>;
  audioConfig?: Record<string, unknown>;
}

export async function synthesize(
  request: SynthesizeRequest
): Promise<Buffer> {
  if (getAuthMode() === "api-key") {
    return synthesizeViaGeminiApi(request, getGeminiApiKey());
  }

  const token = getAccessToken();
  const project = getProject();

  const res = await fetch(`${API_BASE}/text:synthesize`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "x-goog-user-project": project,
    },
    body: JSON.stringify(request),
  });

  if (!res.ok) {
    const err = await res
      .json()
      .catch(() => ({ error: { message: res.statusText } }));
    const msg =
      (err as { error?: { message?: string } })?.error?.message ||
      `API error ${res.status}`;
    throw new Error(msg);
  }

  const data = (await res.json()) as SynthesizeResponse;
  return Buffer.from(data.audioContent, "base64");
}

export interface VoiceInfo {
  name: string;
  languageCodes: string[];
  ssmlGender: string;
  naturalSampleRateHertz: number;
}

export async function listVoices(
  languageCode?: string
): Promise<VoiceInfo[]> {
  if (getAuthMode() === "api-key") {
    // No voices endpoint on the Gemini API — return the documented set
    return listGeminiVoices();
  }

  const token = getAccessToken();
  const project = getProject();

  const url = new URL(`${API_BASE}/voices`);
  if (languageCode) url.searchParams.set("languageCode", languageCode);

  const res = await fetch(url.toString(), {
    headers: {
      Authorization: `Bearer ${token}`,
      "x-goog-user-project": project,
    },
  });

  if (!res.ok) {
    const err = await res
      .json()
      .catch(() => ({ error: { message: res.statusText } }));
    const msg =
      (err as { error?: { message?: string } })?.error?.message ||
      `API error ${res.status}`;
    throw new Error(msg);
  }

  const data = (await res.json()) as { voices: VoiceInfo[] };
  return data.voices || [];
}
