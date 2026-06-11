import { Command } from "commander";

// geminiApiId is the equivalent model on the Gemini Developer API
// (GEMINI_API_KEY fallback mode) — cloud ids are mapped automatically.
const MODELS = [
  {
    id: "gemini-2.5-flash-tts",
    geminiApiId: "gemini-2.5-flash-preview-tts",
    description: "Fast, cost-efficient TTS. Good quality at lower latency.",
    speed: "Fast",
    quality: "Good",
  },
  {
    id: "gemini-2.5-flash-lite-tts",
    geminiApiId: null,
    description:
      "Ultra-fast preview TTS. Lowest latency. No Gemini API equivalent (falls back to flash).",
    speed: "Ultra-fast",
    quality: "Preview",
  },
  {
    id: "gemini-2.5-pro-tts",
    geminiApiId: "gemini-2.5-pro-preview-tts",
    description: "Best quality TTS. Most expressive and natural.",
    speed: "Slower",
    quality: "Best",
  },
  {
    id: "gemini-3.1-flash-tts-preview",
    geminiApiId: "gemini-3.1-flash-tts-preview",
    description: "Newest flash TTS. Gemini API (GEMINI_API_KEY mode) only.",
    speed: "Fast",
    quality: "Good",
  },
];

export function registerModelsCommand(program: Command) {
  program
    .command("models")
    .description("List available Gemini TTS models")
    .action(async () => {
      try {
        console.log(JSON.stringify({ ok: true, data: MODELS }));
      } catch (e) {
        console.error(
          JSON.stringify({
            ok: false,
            error: e instanceof Error ? e.message : String(e),
          })
        );
        process.exit(1);
      }
    });
}
