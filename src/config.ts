import { config } from "dotenv";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { execSync } from "child_process";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load .env from project root (one level up from src/ or dist/)
config({ path: join(__dirname, "..", ".env") });

function fail(error: string): never {
  console.error(JSON.stringify({ ok: false, error }));
  process.exit(1);
}

export function getProject(): string {
  const project = process.env.GOOGLE_CLOUD_PROJECT;
  if (!project) {
    fail(
      "GOOGLE_CLOUD_PROJECT not set. Copy .env.example to .env and add your GCP project ID."
    );
  }
  return project;
}

export function getGeminiApiKey(): string {
  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    fail("GEMINI_API_KEY not set. Add it to .env.");
  }
  return key;
}

let cachedToken: { token: string; expiresAt: number } | null = null;

function tryGetAccessToken(): string | null {
  // Cache token for 50 minutes (they last 60)
  if (cachedToken && Date.now() < cachedToken.expiresAt) {
    return cachedToken.token;
  }

  try {
    const token = execSync("gcloud auth print-access-token", {
      encoding: "utf-8",
      stdio: ["pipe", "pipe", "pipe"],
    }).trim();

    cachedToken = {
      token,
      expiresAt: Date.now() + 50 * 60 * 1000,
    };

    return token;
  } catch {
    return null;
  }
}

export function getAccessToken(): string {
  const token = tryGetAccessToken();
  if (!token) {
    fail("Failed to get access token. Run: gcloud auth login");
  }
  return token;
}

export type AuthMode = "gcloud" | "api-key";

let resolvedMode: AuthMode | null = null;

/**
 * Pick the auth path once per process:
 *   1. GEMINI_TTS_AUTH=gcloud|api-key forces a path
 *   2. gcloud (Cloud TTS endpoint) when GOOGLE_CLOUD_PROJECT is set and
 *      `gcloud auth print-access-token` works
 *   3. GEMINI_API_KEY (Gemini Developer API endpoint) as fallback
 */
export function getAuthMode(): AuthMode {
  if (resolvedMode) return resolvedMode;

  const forced = process.env.GEMINI_TTS_AUTH;
  if (forced) {
    if (forced !== "gcloud" && forced !== "api-key") {
      fail(`Invalid GEMINI_TTS_AUTH="${forced}". Use "gcloud" or "api-key".`);
    }
    if (forced === "api-key") getGeminiApiKey();
    resolvedMode = forced;
    return resolvedMode;
  }

  if (process.env.GOOGLE_CLOUD_PROJECT && tryGetAccessToken()) {
    resolvedMode = "gcloud";
    return resolvedMode;
  }

  if (process.env.GEMINI_API_KEY) {
    process.stderr.write(
      "gcloud auth unavailable — falling back to GEMINI_API_KEY (Gemini API)\n"
    );
    resolvedMode = "api-key";
    return resolvedMode;
  }

  fail(
    "No auth available. Either run `gcloud auth login` (Cloud TTS, needs GOOGLE_CLOUD_PROJECT in .env) or set GEMINI_API_KEY in .env (Gemini API)."
  );
}
