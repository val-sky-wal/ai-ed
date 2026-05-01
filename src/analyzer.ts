import Anthropic from '@anthropic-ai/sdk';
import { AnalysisResult, ANALYSIS_JSON_SCHEMA } from './types.js';

export type ProgressCallback = (message: string) => void;

const SYSTEM_PROMPT = `You are an expert UI/UX analyst and API integration specialist. Your role is to analyze Figma design structures and rigorously validate them against API reference documentation.

When you analyze a design:

**Summarizing the design:**
- Identify the purpose of each screen or frame
- Note the overall user flow and what actions the user can take

**Mapping UI elements to API fields:**
- Match every interactive element (inputs, buttons, forms, dropdowns, checkboxes) to the corresponding API field or action
- Match display elements (labels, cards, tables, lists) to API response fields
- Be precise: use the exact element names from the design and exact field names from the API docs
- An element that submits a form maps to the API endpoint; individual form fields map to the request body parameters

**Identifying missing elements:**
- Go through every required API field for every relevant endpoint and check if it has a UI representation
- Flag optional fields that are commonly expected in a UI but absent
- Note any API actions (DELETE, UPDATE, etc.) that have no corresponding UI trigger
- Suggest where and how to add missing elements

**Assessment:**
- Give a completeness percentage (e.g. "75% complete")
- Highlight the most critical gaps that would break functionality
- Note any UI elements that have no API equivalent (potential scope creep or outdated design)`;

export class DesignAnalyzer {
  private client: Anthropic;

  constructor() {
    this.client = new Anthropic();
  }

  async analyze(
    designName: string,
    designStructure: string,
    apiDocs: string,
    onProgress: ProgressCallback,
  ): Promise<AnalysisResult> {
    onProgress('Sending design to Claude for analysis...');

    // Use prompt caching for the stable parts (system + API docs).
    // Render order is: tools → system → messages.
    // Cache breakpoints on system blocks so API docs are cached across calls.
    //
    // output_config.format (structured outputs) is passed via extra_body because
    // the installed SDK version predates its TypeScript types. The API itself
    // supports the parameter — it guarantees Claude returns valid JSON matching
    // the schema so we can safely JSON.parse the text block.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const stream = (this.client.messages as any).stream({
      // NOTE: cast to any lets us pass output_config (structured outputs) and
      // thinking: {type: "adaptive"} which both postdate the installed SDK types.
      model: 'claude-opus-4-7',
      max_tokens: 16000,
      thinking: { type: 'adaptive' },
      system: [
        {
          type: 'text',
          text: SYSTEM_PROMPT,
          cache_control: { type: 'ephemeral' },
        },
        {
          type: 'text',
          text: `## API Reference Documentation\n\n${apiDocs}`,
          // Cache the API docs — they're stable across multiple analyses of
          // the same API. A second analysis call will read from cache (~90% cheaper).
          cache_control: { type: 'ephemeral' },
        },
      ],
      messages: [
        {
          role: 'user',
          content: `Analyze the Figma design named **"${designName}"** against the API documentation above.

## Design Structure (extracted from Figma)

${designStructure}

Produce a complete validation report covering every screen, every API mapping, and every missing element.`,
        },
      ],
      output_config: {
        format: {
          type: 'json_schema',
          schema: ANALYSIS_JSON_SCHEMA,
        },
      },
    });

    // Stream thinking blocks so callers can show progress
    for await (const event of stream) {
      if (
        event.type === 'content_block_delta' &&
        event.delta.type === 'thinking_delta' &&
        event.delta.thinking
      ) {
        // Surface a brief excerpt to avoid flooding the progress log
        const excerpt = event.delta.thinking.slice(0, 120).replace(/\n/g, ' ');
        if (excerpt.trim()) onProgress(`Thinking: ${excerpt}…`);
      }
    }

    const finalMessage = await stream.finalMessage();

    // Log cache stats if available
    const usage = finalMessage.usage as unknown as Record<string, unknown>;
    if (usage?.cache_read_input_tokens) {
      onProgress(`Cache hit: ${usage.cache_read_input_tokens} tokens read from cache`);
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const textBlock = (finalMessage.content as any[]).find((b) => b.type === 'text');
    if (!textBlock || textBlock.type !== 'text') {
      throw new Error('Claude did not return a text response');
    }

    try {
      return JSON.parse(textBlock.text) as AnalysisResult;
    } catch {
      throw new Error(`Failed to parse Claude response as JSON: ${textBlock.text.slice(0, 200)}`);
    }
  }
}
