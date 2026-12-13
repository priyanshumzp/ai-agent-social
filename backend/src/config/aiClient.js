import OpenAI from 'openai';
import { requireAIConfig } from './env.js';

let cachedOpenAIClient = null;
let cachedOpenAIKey = null;

function getOpenAISDKClient(apiKey) {
  if (!cachedOpenAIClient || cachedOpenAIKey !== apiKey) {
    cachedOpenAIClient = new OpenAI({ apiKey });
    cachedOpenAIKey = apiKey;
  }
  return cachedOpenAIClient;
}

/**
 * Generates an embedding vector for input text using the configured AI provider
 * (Gemini native REST API with x-goog-api-key, or OpenAI SDK).
 */
export async function createEmbedding(text) {
  const config = requireAIConfig();

  if (config.provider === 'gemini') {
    const url = `${config.baseURL.replace(/\/$/, '')}/models/${config.embeddingModel}:embedContent`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': config.apiKey,
      },
      body: JSON.stringify({
        content: { parts: [{ text }] },
      }),
    });

    const data = await response.json();
    if (!response.ok || !Array.isArray(data?.embedding?.values)) {
      const error = new Error(data?.error?.message || `Gemini embedding error (${response.status})`);
      error.statusCode = response.status >= 400 ? response.status : 502;
      error.code = 'AI_EMBEDDING_ERROR';
      throw error;
    }

    return data.embedding.values;
  }

  const client = getOpenAISDKClient(config.apiKey);
  const result = await client.embeddings.create({
    model: config.embeddingModel,
    input: text,
  });
  return result.data[0].embedding;
}

/**
 * Generates a chat completion (optionally requesting JSON output) using the configured provider.
 */
export async function generateChatCompletion({
  systemPrompt,
  userPrompt,
  temperature = 0.3,
  maxTokens = 512,
  jsonMode = false,
}) {
  const config = requireAIConfig();

  if (config.provider === 'gemini') {
    const url = `${config.baseURL.replace(/\/$/, '')}/models/${config.chatModel}:generateContent`;
    const body = {
      ...(systemPrompt
        ? { systemInstruction: { parts: [{ text: systemPrompt }] } }
        : {}),
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: {
        temperature,
        maxOutputTokens: maxTokens,
        ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
      },
    };

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': config.apiKey,
      },
      body: JSON.stringify(body),
    });

    const data = await response.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!response.ok || typeof text !== 'string') {
      const error = new Error(data?.error?.message || `Gemini chat error (${response.status})`);
      error.statusCode = response.status >= 400 ? response.status : 502;
      error.code = 'AI_COMPLETION_ERROR';
      throw error;
    }

    return text;
  }

  const client = getOpenAISDKClient(config.apiKey);
  const completion = await client.chat.completions.create({
    model: config.chatModel,
    temperature,
    max_tokens: maxTokens,
    ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
    messages: [
      ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
      { role: 'user', content: userPrompt },
    ],
  });

  const text = completion?.choices?.[0]?.message?.content;
  if (typeof text !== 'string') {
    const error = new Error('OpenAI chat completion returned empty content');
    error.statusCode = 502;
    error.code = 'AI_COMPLETION_ERROR';
    throw error;
  }
  return text;
}
