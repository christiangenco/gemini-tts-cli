import { Command } from "commander";
import { synthesize } from "../api.js";
import pLimit from "p-limit";
import { readFileSync, writeFileSync, unlinkSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { execFileSync } from "child_process";

const DEFAULT_VOICE = "Kore";
const DEFAULT_MODEL = "gemini-2.5-flash-tts";
const DEFAULT_FORMAT = "LINEAR16";
const DEFAULT_SAMPLE_RATE = 24000;
const MAX_BYTES = 4000;

function readTextInput(
  text: string | undefined,
  filePath: string | undefined
): string {
  if (filePath) {
    return readFileSync(filePath, "utf-8").trim();
  }

  if (text && text !== "-") {
    return text;
  }

  // Read from stdin if piped
  if (!process.stdin.isTTY) {
    return readFileSync(0, "utf-8").trim();
  }

  throw new Error(
    'No text provided. Usage: gemini-tts-cli speak "text" or echo "text" | gemini-tts-cli speak'
  );
}

/**
 * Split text into chunks that fit within the API byte limit.
 * Splits on sentence boundaries, falling back to clause/word boundaries.
 */
function chunkText(text: string, maxBytes: number): string[] {
  const textBytes = Buffer.byteLength(text, "utf-8");
  if (textBytes <= maxBytes) return [text];

  const chunks: string[] = [];
  // Split on sentence-ending punctuation followed by space
  const sentences = text.match(/[^.!?]+[.!?]+[\s]?|[^.!?]+$/g) || [text];
  let current = "";

  for (const sentence of sentences) {
    const combined = current + sentence;
    if (Buffer.byteLength(combined, "utf-8") <= maxBytes) {
      current = combined;
    } else {
      if (current) chunks.push(current.trim());
      // If a single sentence exceeds the limit, split on clauses/words
      if (Buffer.byteLength(sentence, "utf-8") > maxBytes) {
        const words = sentence.split(/\s+/);
        current = "";
        for (const word of words) {
          const next = current ? current + " " + word : word;
          if (Buffer.byteLength(next, "utf-8") > maxBytes) {
            if (current) chunks.push(current.trim());
            current = word;
          } else {
            current = next;
          }
        }
      } else {
        current = sentence;
      }
    }
  }
  if (current.trim()) chunks.push(current.trim());

  return chunks;
}

/**
 * Concatenate multiple WAV buffers (all must have same format/sample rate).
 * Strips headers from subsequent files and rebuilds a single WAV.
 */
function concatWavBuffers(buffers: Buffer[]): Buffer {
  if (buffers.length === 1) return buffers[0];

  // Each WAV has a 44-byte header (standard PCM)
  const dataChunks = buffers.map((buf) => {
    // Find the "data" subchunk
    const dataOffset = buf.indexOf("data", 0, "ascii");
    if (dataOffset === -1) {
      // Fallback: assume 44-byte header
      return buf.subarray(44);
    }
    // "data" marker (4 bytes) + size (4 bytes) = 8 bytes before PCM data
    return buf.subarray(dataOffset + 8);
  });

  const totalDataSize = dataChunks.reduce((sum, chunk) => sum + chunk.length, 0);

  // Rebuild WAV header from first buffer's header
  const header = Buffer.from(buffers[0].subarray(0, 44));
  // Update RIFF chunk size (file size - 8)
  header.writeUInt32LE(totalDataSize + 36, 4);
  // Update data subchunk size
  header.writeUInt32LE(totalDataSize, 40);

  return Buffer.concat([header, ...dataChunks]);
}

/**
 * Concatenate MP3 buffers by simple concatenation (MP3 is frame-based).
 */
function concatMp3Buffers(buffers: Buffer[]): Buffer {
  return Buffer.concat(buffers);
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

export function registerSpeakCommand(program: Command) {
  program
    .command("speak")
    .description("Convert text to speech (single speaker)")
    .argument("[text]", "Text to convert (or use --file / stdin)")
    .option("-o, --output <path>", "Output audio file path")
    .option("--voice <name>", `Voice name (default: ${DEFAULT_VOICE})`)
    .option("--model <id>", `Model ID (default: ${DEFAULT_MODEL})`)
    .option("--prompt <text>", "Style/delivery instruction (e.g. 'speak warmly like a podcast host')")
    .option("--format <fmt>", `Audio format: LINEAR16, MP3, OGG_OPUS, MULAW, ALAW (default: ${DEFAULT_FORMAT})`)
    .option("--sample-rate <hz>", "Sample rate in Hz", String(DEFAULT_SAMPLE_RATE))
    .option("--language <code>", "Language code (default: en-US)", "en-US")
    .option("--file <path>", "Read text from file instead of argument")
    .action(
      async (
        text: string | undefined,
        opts: {
          output?: string;
          voice?: string;
          model?: string;
          prompt?: string;
          format?: string;
          sampleRate?: string;
          language?: string;
          file?: string;
        }
      ) => {
        try {
          const inputText = readTextInput(text, opts.file);
          const voice = opts.voice || DEFAULT_VOICE;
          const model = opts.model || DEFAULT_MODEL;
          const format = opts.format || DEFAULT_FORMAT;
          const sampleRate = parseInt(opts.sampleRate || String(DEFAULT_SAMPLE_RATE));
          const language = opts.language || "en-US";

          // Check if we need to chunk
          // Account for prompt bytes too since both count toward the 4000 limit
          const promptBytes = opts.prompt
            ? Buffer.byteLength(opts.prompt, "utf-8")
            : 0;
          const effectiveMax = MAX_BYTES - promptBytes;
          if (effectiveMax <= 0) {
            throw new Error("Prompt is too long — must be under 4000 bytes.");
          }

          const chunks = chunkText(inputText, effectiveMax);

          if (chunks.length > 1) {
            process.stderr.write(
              `Text exceeds 4000 byte limit, splitting into ${chunks.length} chunks...\n`
            );
          }

          const limit = pLimit(12);

          const audioBuffers = await Promise.all(
            chunks.map((chunk, i) =>
              limit(async () => {
                if (chunks.length > 1) {
                  process.stderr.write(
                    `  Generating chunk ${i + 1}/${chunks.length} (${Buffer.byteLength(chunk, "utf-8")} bytes)...\n`
                  );
                }

                const input: Record<string, string> = { text: chunk };
                if (opts.prompt) input.prompt = opts.prompt;

                return synthesize({
                  input,
                  voice: {
                    languageCode: language,
                    name: voice,
                    modelName: model,
                  },
                  audioConfig: {
                    audioEncoding: format,
                    sampleRateHertz: sampleRate,
                  },
                });
              })
            )
          );

          // Combine chunks if needed
          let finalAudio: Buffer;
          if (audioBuffers.length === 1) {
            finalAudio = audioBuffers[0];
          } else if (format === "LINEAR16") {
            finalAudio = concatWavBuffers(audioBuffers);
          } else if (format === "MP3") {
            finalAudio = concatMp3Buffers(audioBuffers);
          } else {
            // For OGG_OPUS, MULAW, ALAW — use ffmpeg to concat
            finalAudio = concatWithFfmpeg(audioBuffers, format);
          }

          if (opts.output) {
            writeFileSync(opts.output, finalAudio);
            console.log(
              JSON.stringify({
                ok: true,
                data: {
                  file: opts.output,
                  voice,
                  model,
                  characters: inputText.length,
                  chunks: chunks.length,
                  bytes: finalAudio.length,
                },
              })
            );
          } else if (process.stdout.isTTY) {
            // Play directly (macOS)
            const ext = fileExtForFormat(format);
            const tmpFile = join(
              tmpdir(),
              `gemini-tts-${Date.now()}.${ext}`
            );
            writeFileSync(tmpFile, finalAudio);
            try {
              execFileSync("afplay", [tmpFile], { stdio: "inherit" });
            } finally {
              try {
                unlinkSync(tmpFile);
              } catch {
                // ignore cleanup errors
              }
            }
          } else {
            // Pipe raw audio to stdout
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

function concatWithFfmpeg(buffers: Buffer[], format: string): Buffer {
  const ext = fileExtForFormat(format);
  const tmpFiles: string[] = [];

  try {
    // Write chunks to temp files
    for (let i = 0; i < buffers.length; i++) {
      const tmpFile = join(tmpdir(), `gemini-tts-chunk-${Date.now()}-${i}.${ext}`);
      writeFileSync(tmpFile, buffers[i]);
      tmpFiles.push(tmpFile);
    }

    // Create ffmpeg concat list
    const listFile = join(tmpdir(), `gemini-tts-concat-${Date.now()}.txt`);
    const listContent = tmpFiles.map((f) => `file '${f}'`).join("\n");
    writeFileSync(listFile, listContent);

    const outFile = join(tmpdir(), `gemini-tts-out-${Date.now()}.${ext}`);
    execFileSync(
      "ffmpeg",
      ["-y", "-f", "concat", "-safe", "0", "-i", listFile, "-c", "copy", outFile],
      { stdio: ["ignore", "ignore", "ignore"] }
    );

    const result = readFileSync(outFile);

    // Cleanup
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
