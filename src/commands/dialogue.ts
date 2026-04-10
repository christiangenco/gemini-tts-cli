import { Command } from "commander";
import { synthesize } from "../api.js";
import { readFileSync, writeFileSync, unlinkSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { execFileSync } from "child_process";

const DEFAULT_MODEL = "gemini-2.5-flash-tts";
const DEFAULT_FORMAT = "LINEAR16";
const DEFAULT_SAMPLE_RATE = 24000;
const MAX_BYTES = 4000;

interface ScriptFile {
  speakers: Record<string, { voice: string }>;
  prompt?: string;
  lines: Array<{ speaker: string; text: string }>;
}

interface Turn {
  speaker: string;
  text: string;
}

/**
 * Split dialogue turns into chunks that fit within the 4000-byte API limit.
 * Each chunk is a group of turns whose combined text (when formatted as
 * multiSpeakerMarkup turns) stays under the limit.
 *
 * The byte counting uses the text content of the turns since that's what
 * the API counts against its limit.
 */
function chunkTurns(turns: Turn[], maxBytes: number): Turn[][] {
  // Estimate: the API counts combined text bytes across all turns
  // plus prompt bytes. We'll be conservative.
  const chunks: Turn[][] = [];
  let currentChunk: Turn[] = [];
  let currentBytes = 0;

  for (const turn of turns) {
    // Each turn contributes its text bytes plus the speaker alias overhead
    const turnBytes = Buffer.byteLength(
      `${turn.speaker}: ${turn.text}`,
      "utf-8"
    );

    if (currentChunk.length > 0 && currentBytes + turnBytes + 1 > maxBytes) {
      chunks.push(currentChunk);
      currentChunk = [];
      currentBytes = 0;
    }

    currentChunk.push(turn);
    currentBytes += turnBytes + 1; // +1 for newline

    // If a single turn exceeds the limit, it still goes in its own chunk
    // (the API will error, but we can't split a single turn)
  }

  if (currentChunk.length > 0) {
    chunks.push(currentChunk);
  }

  return chunks;
}

/**
 * Concatenate multiple WAV buffers (all must have same format/sample rate).
 */
function concatWavBuffers(buffers: Buffer[]): Buffer {
  if (buffers.length === 1) return buffers[0];

  const dataChunks = buffers.map((buf) => {
    const dataOffset = buf.indexOf("data", 0, "ascii");
    if (dataOffset === -1) return buf.subarray(44);
    return buf.subarray(dataOffset + 8);
  });

  const totalDataSize = dataChunks.reduce(
    (sum, chunk) => sum + chunk.length,
    0
  );

  const header = Buffer.from(buffers[0].subarray(0, 44));
  header.writeUInt32LE(totalDataSize + 36, 4);
  header.writeUInt32LE(totalDataSize, 40);

  return Buffer.concat([header, ...dataChunks]);
}

function concatMp3Buffers(buffers: Buffer[]): Buffer {
  return Buffer.concat(buffers);
}

function concatWithFfmpeg(buffers: Buffer[], format: string): Buffer {
  const ext = fileExtForFormat(format);
  const tmpFiles: string[] = [];

  try {
    for (let i = 0; i < buffers.length; i++) {
      const tmpFile = join(
        tmpdir(),
        `gemini-tts-dialogue-chunk-${Date.now()}-${i}.${ext}`
      );
      writeFileSync(tmpFile, buffers[i]);
      tmpFiles.push(tmpFile);
    }

    const listFile = join(tmpdir(), `gemini-tts-dialogue-concat-${Date.now()}.txt`);
    writeFileSync(listFile, tmpFiles.map((f) => `file '${f}'`).join("\n"));

    const outFile = join(
      tmpdir(),
      `gemini-tts-dialogue-out-${Date.now()}.${ext}`
    );
    execFileSync(
      "ffmpeg",
      ["-y", "-f", "concat", "-safe", "0", "-i", listFile, "-c", "copy", outFile],
      { stdio: ["ignore", "ignore", "ignore"] }
    );

    const result = readFileSync(outFile);
    unlinkSync(listFile);
    unlinkSync(outFile);
    return result;
  } finally {
    for (const f of tmpFiles) {
      try {
        unlinkSync(f);
      } catch {
        // ignore
      }
    }
  }
}

function fileExtForFormat(format: string): string {
  switch (format) {
    case "MP3":
      return "mp3";
    case "OGG_OPUS":
      return "ogg";
    default:
      return "wav";
  }
}

export function registerDialogueCommand(program: Command) {
  program
    .command("dialogue")
    .description(
      "Generate multi-speaker dialogue (podcast-style) via Gemini TTS"
    )
    .option("--script <path>", "JSON script file with speakers and lines")
    .option("-o, --output <path>", "Output audio file path")
    .option("--model <id>", `Model ID (default: ${DEFAULT_MODEL})`)
    .option(
      "--prompt <text>",
      "Style/delivery instruction for the entire dialogue"
    )
    .option(
      "--format <fmt>",
      `Audio format: LINEAR16, MP3, OGG_OPUS, MULAW, ALAW (default: ${DEFAULT_FORMAT})`
    )
    .option(
      "--sample-rate <hz>",
      "Sample rate in Hz",
      String(DEFAULT_SAMPLE_RATE)
    )
    .option("--language <code>", "Language code (default: en-US)", "en-US")
    .action(
      async (opts: {
        script?: string;
        output?: string;
        model?: string;
        prompt?: string;
        format?: string;
        sampleRate?: string;
        language?: string;
      }) => {
        try {
          if (!opts.script) {
            throw new Error(
              "--script is required. Provide a JSON file with speakers and lines."
            );
          }

          const scriptContent = readFileSync(opts.script, "utf-8");
          const script: ScriptFile = JSON.parse(scriptContent);

          if (!script.speakers || !script.lines) {
            throw new Error(
              'Script must have "speakers" and "lines" properties.'
            );
          }

          // Validate all speakers in lines exist in speakers map
          for (const line of script.lines) {
            if (!script.speakers[line.speaker]) {
              throw new Error(
                `Speaker "${line.speaker}" in lines not found in speakers map. Available: ${Object.keys(script.speakers).join(", ")}`
              );
            }
          }

          const model = opts.model || DEFAULT_MODEL;
          const format = opts.format || DEFAULT_FORMAT;
          const sampleRate = parseInt(
            opts.sampleRate || String(DEFAULT_SAMPLE_RATE)
          );
          const language = opts.language || "en-US";
          const prompt = opts.prompt || script.prompt;

          // Build speaker voice configs
          const speakerVoiceConfigs = Object.entries(script.speakers).map(
            ([alias, config]) => ({
              speakerAlias: alias,
              speakerId: config.voice,
            })
          );

          // Build turns
          const turns: Turn[] = script.lines.map((line) => ({
            speaker: line.speaker,
            text: line.text,
          }));

          const totalChars = turns.reduce(
            (sum, t) => sum + t.text.length,
            0
          );

          // Account for prompt bytes in the limit
          const promptBytes = prompt
            ? Buffer.byteLength(prompt, "utf-8")
            : 0;
          const effectiveMax = MAX_BYTES - promptBytes;
          if (effectiveMax <= 0) {
            throw new Error("Prompt is too long — must leave room for text under 4000 bytes.");
          }

          const chunks = chunkTurns(turns, effectiveMax);

          process.stderr.write(
            `Generating dialogue: ${turns.length} lines, ${totalChars} chars, ${Object.keys(script.speakers).length} speakers, model=${model}` +
              (chunks.length > 1 ? `, ${chunks.length} chunks` : "") +
              "\n"
          );

          const audioBuffers: Buffer[] = [];

          for (let i = 0; i < chunks.length; i++) {
            const chunkTurnList = chunks[i];
            const chunkChars = chunkTurnList.reduce(
              (sum, t) => sum + t.text.length,
              0
            );

            if (chunks.length > 1) {
              process.stderr.write(
                `  Chunk ${i + 1}/${chunks.length}: ${chunkTurnList.length} lines, ${chunkChars} chars...\n`
              );
            }

            const input: Record<string, unknown> = {
              multiSpeakerMarkup: {
                turns: chunkTurnList,
              },
            };
            if (prompt) input.prompt = prompt;

            const audioBuffer = await synthesize({
              input: input as {
                multiSpeakerMarkup: {
                  turns: Array<{ speaker: string; text: string }>;
                };
                prompt?: string;
              },
              voice: {
                languageCode: language,
                modelName: model,
                multiSpeakerVoiceConfig: {
                  speakerVoiceConfigs,
                },
              },
              audioConfig: {
                audioEncoding: format,
                sampleRateHertz: sampleRate,
              },
            });

            audioBuffers.push(audioBuffer);
          }

          // Combine chunks if needed
          let finalAudio: Buffer;
          if (audioBuffers.length === 1) {
            finalAudio = audioBuffers[0];
          } else if (format === "LINEAR16") {
            finalAudio = concatWavBuffers(audioBuffers);
          } else if (format === "MP3") {
            finalAudio = concatMp3Buffers(audioBuffers);
          } else {
            finalAudio = concatWithFfmpeg(audioBuffers, format);
          }

          if (opts.output) {
            writeFileSync(opts.output, finalAudio);
            console.log(
              JSON.stringify({
                ok: true,
                data: {
                  file: opts.output,
                  model,
                  lines: turns.length,
                  speakers: Object.keys(script.speakers).length,
                  characters: totalChars,
                  chunks: chunks.length,
                  bytes: finalAudio.length,
                },
              })
            );
          } else if (process.stdout.isTTY) {
            const ext = fileExtForFormat(format);
            const tmpFile = join(
              tmpdir(),
              `gemini-tts-dialogue-${Date.now()}.${ext}`
            );
            writeFileSync(tmpFile, finalAudio);
            try {
              execFileSync("afplay", [tmpFile], { stdio: "inherit" });
            } finally {
              try {
                unlinkSync(tmpFile);
              } catch {
                // ignore
              }
            }
          } else {
            process.stdout.write(finalAudio);
          }
        } catch (e) {
          console.error(
            JSON.stringify({
              ok: false,
              error: e instanceof Error ? e.message : String(e),
            })
          );
          process.exit(1);
        }
      }
    );
}
