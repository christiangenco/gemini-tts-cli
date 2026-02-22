import { config } from "dotenv";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { execSync } from "child_process";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load .env from project root (one level up from src/ or dist/)
config({ path: join(__dirname, "..", ".env") });

export function getProject(): string {
  const project = process.env.GOOGLE_CLOUD_PROJECT;
  if (!project) {
    console.error(
      JSON.stringify({
        ok: false,
        error:
          "GOOGLE_CLOUD_PROJECT not set. Copy .env.example to .env and add your GCP project ID.",
      })
    );
    process.exit(1);
  }
  return project;
}

let cachedToken: { token: string; expiresAt: number } | null = null;

export function getAccessToken(): string {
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
    console.error(
      JSON.stringify({
        ok: false,
        error:
          "Failed to get access token. Run: gcloud auth login",
      })
    );
    process.exit(1);
  }
}
