import { Command } from "commander";

const MODELS = [
  {
    id: "gemini-2.5-flash-tts",
    description: "Fast, cost-efficient TTS. Good quality at lower latency.",
    speed: "Fast",
    quality: "Good",
  },
  {
    id: "gemini-2.5-flash-lite-tts",
    description: "Ultra-fast preview TTS. Lowest latency.",
    speed: "Ultra-fast",
    quality: "Preview",
  },
  {
    id: "gemini-2.5-pro-tts",
    description: "Best quality TTS. Most expressive and natural.",
    speed: "Slower",
    quality: "Best",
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
