/**
 * Minimal type declaration for @anthropic-ai/sdk in the worker.
 * The full SDK is installed in the workspace (apps/web) and reachable at
 * runtime via the pnpm workspace store. This declaration satisfies the
 * TypeScript compiler without a separate worker-level dep declaration.
 */
declare module '@anthropic-ai/sdk' {
  interface MessagesCreateParams {
    model: string;
    max_tokens: number;
    system?: string;
    messages: Array<{ role: string; content: unknown }>;
  }

  interface ContentBlock {
    type: string;
    text?: string;
  }

  interface Message {
    content: ContentBlock[];
    usage: { input_tokens: number; output_tokens: number };
    model: string;
  }

  interface Messages {
    create(params: MessagesCreateParams): Promise<Message>;
  }

  class Anthropic {
    constructor(options: { apiKey: string; timeout?: number });
    messages: Messages;
  }

  export default Anthropic;
  export { Anthropic };
}
