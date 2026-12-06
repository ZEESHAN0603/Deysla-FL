import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

export const NVIDIA_MODELS = {
  PRIMARY_CHAT: 'qwen/qwen2.5-72b-instruct',
  AGENT_TOOLS: 'nvidia/nemotron-3.5-lightning-30b-a3b',
  RERANKER: 'nvidia/nemotron-3.5-rerank-1b',
} as const;

export const NVIDIA_ENDPOINTS = {
  CHAT_BASE_URL: process.env.NVIDIA_CHAT_BASE_URL?.trim() || 'https://integrate.api.nvidia.com/v1',
  RERANK_URL:
    process.env.NVIDIA_RERANK_URL?.trim() ||
    'https://ai.api.nvidia.com/v1/retrieval/nvidia/nemotron-3.5-rerank-1b/reranking',
} as const;

export function getNvidiaApiKey(): string {
  return process.env.NVIDIA_API_KEY?.trim() || '';
}

export function isNvidiaConfigured(): boolean {
  const key = getNvidiaApiKey();
  return Boolean(key && !key.startsWith('your-') && !key.startsWith('MY_'));
}

export interface ChatMessageParam {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  name?: string;
  tool_call_id?: string;
  tool_calls?: ToolCall[];
}

export interface ToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, any>;
  };
}

export interface ToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}

export interface ChatCompletionOptions {
  model: string;
  messages: ChatMessageParam[];
  tools?: ToolDefinition[];
  toolChoice?: 'auto' | 'none';
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
}

export interface ChatCompletionResponse {
  content: string | null;
  toolCalls: ToolCall[];
  model: string;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
}

export async function callNvidiaChatCompletion(
  options: ChatCompletionOptions
): Promise<ChatCompletionResponse> {
  const apiKey = getNvidiaApiKey();
  if (!apiKey) {
    throw new Error('NVIDIA_API_KEY is not configured on the server.');
  }

  const endpoint = `${NVIDIA_ENDPOINTS.CHAT_BASE_URL.replace(/\/+$/, '')}/chat/completions`;
  const payload: Record<string, any> = {
    model: options.model,
    messages: options.messages,
    temperature: options.temperature ?? 0.3,
    max_tokens: options.maxTokens ?? 1024,
  };

  if (options.tools && options.tools.length > 0) {
    payload.tools = options.tools;
    payload.tool_choice = options.toolChoice ?? 'auto';
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(options.timeoutMs ?? 30000),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(
      `NVIDIA Chat API (${options.model}) returned HTTP ${response.status}: ${errText.slice(0, 300)}`
    );
  }

  const data: any = await response.json();
  const choice = data?.choices?.[0]?.message;
  if (!choice) {
    throw new Error(`NVIDIA Chat API (${options.model}) returned an empty response.`);
  }

  return {
    content: typeof choice.content === 'string' ? choice.content : null,
    toolCalls: Array.isArray(choice.tool_calls) ? choice.tool_calls : [],
    model: data?.model || options.model,
    usage: data?.usage,
  };
}

export interface RerankResult {
  index: number;
  logit: number;
}

/**
 * Rerank candidate passages using nvidia/nemotron-3.5-rerank-1b.
 * Returns ranked indices sorted by descending logit score.
 */
export async function callNvidiaReranker(
  queryText: string,
  passages: string[],
  timeoutMs = 12000
): Promise<RerankResult[]> {
  const apiKey = getNvidiaApiKey();
  if (!apiKey) {
    throw new Error('NVIDIA_API_KEY is not configured.');
  }

  if (passages.length === 0) return [];

  const response = await fetch(NVIDIA_ENDPOINTS.RERANK_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      model: NVIDIA_MODELS.RERANKER,
      query: { text: queryText },
      passages: passages.map((text) => ({ text: text.slice(0, 4000) })),
      truncate: 'END',
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(
      `NVIDIA Rerank API returned HTTP ${response.status}: ${errText.slice(0, 300)}`
    );
  }

  const data: any = await response.json();
  const rankings = Array.isArray(data?.rankings) ? data.rankings : [];
  return rankings
    .filter((r: any) => typeof r?.index === 'number')
    .map((r: any) => ({
      index: r.index,
      logit: typeof r.logit === 'number' ? r.logit : 0,
    }));
}
