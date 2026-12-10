import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import type { ProviderRuntimeInfo } from '../shared/types.ts';

type SupportedProvider = ProviderRuntimeInfo['provider'];

function getConfiguredProvider(): SupportedProvider {
  const raw = (process.env.LLM_PROVIDER || 'gemini').trim().toLowerCase();
  if (raw === 'openai' || raw === 'anthropic' || raw === 'openai-compatible') {
    return raw;
  }
  return 'gemini';
}

function getConfiguredModel(provider: SupportedProvider): string {
  const explicit = process.env.LLM_MODEL?.trim();
  if (explicit) return explicit;
  switch (provider) {
    case 'openai':
      return 'gpt-4o-mini';
    case 'anthropic':
      return 'claude-3-5-sonnet-latest';
    case 'openai-compatible':
      return 'llama3.1';
    case 'gemini':
    default:
      return 'gemini-4-hydrogen';
  }
}

function getProviderApiKey(provider: SupportedProvider): string {
  if (provider === 'gemini') {
    return (process.env.GEMINI_API_KEY || process.env.LLM_API_KEY || '').trim();
  }
  if (provider === 'openai') {
    return (process.env.OPENAI_API_KEY || process.env.LLM_API_KEY || '').trim();
  }
  if (provider === 'anthropic') {
    return (process.env.ANTHROPIC_API_KEY || process.env.LLM_API_KEY || '').trim();
  }
  // openai-compatible (e.g., local Ollama may not require an API key)
  return (process.env.LLM_API_KEY || process.env.OPENAI_API_KEY || '').trim();
}

export function getProviderRuntimeInfo(): ProviderRuntimeInfo {
  const provider = getConfiguredProvider();
  const model = getConfiguredModel(provider);
  const baseUrl = process.env.LLM_BASE_URL?.trim() || undefined;
  const apiKey = getProviderApiKey(provider);
  const configured =
    provider === 'openai-compatible'
      ? Boolean(baseUrl)
      : Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY');
  return {
    provider,
    model,
    baseUrl,
    configured,
  };
}

function extractJsonString(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    return trimmed;
  }
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) {
    return fenced[1].trim();
  }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

export interface StructuredPromptOptions {
  systemInstruction: string;
  prompt: string;
  reasoningDepth?: 'medium' | 'high';
  responseSchema?: Record<string, unknown>;
}

async function callGeminiStructured<T>(
  model: string,
  apiKey: string,
  options: StructuredPromptOptions,
): Promise<T> {
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please check Settings > Secrets in AI Studio or your server .env file.',
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const thinkingLevel =
    options.reasoningDepth === 'high' ? ThinkingLevel.HIGH : ThinkingLevel.MEDIUM;

  const config: Record<string, unknown> = {
    systemInstruction: options.systemInstruction,
    responseMimeType: 'application/json',
  };

  if (model.startsWith('gemini-4') || model.startsWith('gemini-3')) {
    config.thinkingConfig = { thinkingLevel };
  }

  if (options.responseSchema) {
    config.responseSchema = options.responseSchema;
  }

  const response = await ai.models.generateContent({
    model,
    contents: options.prompt,
    config,
  });

  const text = response.text;
  if (!text) {
    throw new Error('Model returned an empty response.');
  }
  return JSON.parse(extractJsonString(text)) as T;
}

async function callOpenAICompatibleStructured<T>(
  model: string,
  apiKey: string,
  baseUrl: string,
  options: StructuredPromptOptions,
): Promise<T> {
  const endpoint = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: `${options.systemInstruction}\n\nReturn strictly valid JSON only with no markdown commentary.`,
        },
        { role: 'user', content: options.prompt },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Provider HTTP ${res.status}: ${errText.slice(0, 300)}`);
  }

  const payload = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = payload.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error('OpenAI-compatible provider returned empty content.');
  }
  return JSON.parse(extractJsonString(content)) as T;
}

async function callAnthropicStructured<T>(
  model: string,
  apiKey: string,
  options: StructuredPromptOptions,
): Promise<T> {
  if (!apiKey) {
    throw new Error('ANTHROPIC_API_KEY is not configured on the server.');
  }
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: 4096,
      system: `${options.systemInstruction}\n\nRespond with a single valid JSON object only.`,
      messages: [{ role: 'user', content: options.prompt }],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Anthropic HTTP ${res.status}: ${errText.slice(0, 300)}`);
  }

  const payload = (await res.json()) as {
    content?: Array<{ type: string; text?: string }>;
  };
  const textBlock = payload.content?.find((c) => c.type === 'text')?.text;
  if (!textBlock) {
    throw new Error('Anthropic returned empty content.');
  }
  return JSON.parse(extractJsonString(textBlock)) as T;
}

export async function generateStructuredJSON<T>(
  options: StructuredPromptOptions,
): Promise<T> {
  const provider = getConfiguredProvider();
  const model = getConfiguredModel(provider);
  const apiKey = getProviderApiKey(provider);

  const maxAttempts = 3;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      if (provider === 'gemini') {
        return await callGeminiStructured<T>(model, apiKey, options);
      }
      if (provider === 'openai') {
        const base = process.env.LLM_BASE_URL?.trim() || 'https://api.openai.com/v1';
        return await callOpenAICompatibleStructured<T>(model, apiKey, base, options);
      }
      if (provider === 'openai-compatible') {
        const base = process.env.LLM_BASE_URL?.trim();
        if (!base) {
          throw new Error('LLM_BASE_URL must be configured for openai-compatible provider.');
        }
        return await callOpenAICompatibleStructured<T>(model, apiKey, base, options);
      }
      if (provider === 'anthropic') {
        return await callAnthropicStructured<T>(model, apiKey, options);
      }
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      // Do not retry auth or invalid config errors
      if (
        msg.includes('not configured') ||
        msg.includes('API_KEY_INVALID') ||
        msg.includes('PERMISSION_DENIED') ||
        msg.includes('401') ||
        msg.includes('403')
      ) {
        throw err;
      }
      if (attempt < maxAttempts) {
        await sleep(500 * attempt);
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Failed to generate AI response.');
}
