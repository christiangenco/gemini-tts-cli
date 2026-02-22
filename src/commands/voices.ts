import { Command } from "commander";
import { listVoices, VoiceInfo } from "../api.js";

export { listVoices };

export function registerVoicesCommand(program: Command) {
  program
    .command("voices")
    .description("List available TTS voices")
    .option("--language <code>", "Filter by language code (default: en-US)", "en-US")
    .option("--filter <text>", "Filter by voice name")
    .option("--gemini", "Show only Gemini TTS voices (short names like Kore, Charon)")
    .action(async (opts: { language?: string; filter?: string; gemini?: boolean }) => {
      try {
        let voices = await listVoices(opts.language);

        if (opts.gemini) {
          // Gemini TTS voices have short names without prefixes like "en-US-"
          voices = voices.filter((v) => !v.name.includes("-"));
        }

        if (opts.filter) {
          const f = opts.filter.toLowerCase();
          voices = voices.filter((v) => v.name.toLowerCase().includes(f));
        }

        const data = voices.map((v: VoiceInfo) => ({
          name: v.name,
          gender: v.ssmlGender,
          languageCodes: v.languageCodes,
          sampleRate: v.naturalSampleRateHertz,
        }));

        console.log(JSON.stringify({ ok: true, count: data.length, data }));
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
