import { Command } from "commander";
import { registerSpeakCommand } from "./commands/speak.js";
import { registerDialogueCommand } from "./commands/dialogue.js";
import { registerVoicesCommand } from "./commands/voices.js";
import { registerModelsCommand } from "./commands/models.js";

const program = new Command();

program
  .name("gemini-tts-cli")
  .version("0.1.0")
  .description("CLI for Google Gemini text-to-speech synthesis");

registerSpeakCommand(program);
registerDialogueCommand(program);
registerVoicesCommand(program);
registerModelsCommand(program);

program.parse();
