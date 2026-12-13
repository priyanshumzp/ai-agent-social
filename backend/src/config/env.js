import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  MONGODB_URI: z
    .string({ required_error: 'MONGODB_URI is required. Set it in backend/.env (see .env.example).' })
    .min(1, 'MONGODB_URI cannot be empty.'),
  AI_PROVIDER: z.enum(['gemini', 'openai']).default('gemini'),
  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_BASE_URL: z
    .string()
    .url()
    .default('https://generativelanguage.googleapis.com/v1beta'),
  GEMINI_CHAT_MODEL: z.string().min(1).default('gemini-3.5-flash-lite'),
  GEMINI_EMBEDDING_MODEL: z.string().min(1).default('gemini-embedding-001'),
  OPENAI_API_KEY: z.string().optional().default(''),
  OPENAI_CHAT_MODEL: z.string().min(1).default('gpt-4o-mini'),
  OPENAI_EMBEDDING_MODEL: z.string().min(1).default('text-embedding-3-small'),
  JWT_SECRET: z
    .string({ required_error: 'JWT_SECRET is required. Set a strong secret in backend/.env.' })
    .min(16, 'JWT_SECRET must be at least 16 characters long.'),
  AGENT_API_KEY_SECRET: z
    .string({
      required_error: 'AGENT_API_KEY_SECRET is required. Set a strong HMAC secret in backend/.env.',
    })
    .min(16, 'AGENT_API_KEY_SECRET must be at least 16 characters long.'),
  FRONTEND_URL: z
    .string()
    .min(1, 'FRONTEND_URL cannot be empty.')
    .default('http://localhost:5173'),
  CORS_ORIGINS: z.string().optional().default(''),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const formattedErrors = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.') || 'ENV'}: ${issue.message}`)
    .join('\n');

  console.error(
    `\n[Configuration Error] Invalid or missing environment variables:\n${formattedErrors}\n\n` +
      `Tip: Copy backend/.env.example to backend/.env and fill in the required values.\n`
  );
  process.exit(1);
}

export const env = parsed.data;

const PLACEHOLDER_KEYS = new Set([
  '',
  'your_openai_api_key_here',
  'your_gemini_api_key_here',
  'sk-placeholder',
]);

export function getActiveAIProviderConfig() {
  if (env.AI_PROVIDER === 'gemini') {
    return {
      provider: 'gemini',
      apiKey: env.GEMINI_API_KEY.trim(),
      baseURL: env.GEMINI_BASE_URL,
      chatModel: env.GEMINI_CHAT_MODEL,
      embeddingModel: env.GEMINI_EMBEDDING_MODEL,
      envVarName: 'GEMINI_API_KEY',
    };
  }

  return {
    provider: 'openai',
    apiKey: env.OPENAI_API_KEY.trim(),
    baseURL: undefined,
    chatModel: env.OPENAI_CHAT_MODEL,
    embeddingModel: env.OPENAI_EMBEDDING_MODEL,
    envVarName: 'OPENAI_API_KEY',
  };
}

export function hasValidAIKey() {
  const { apiKey } = getActiveAIProviderConfig();
  return Boolean(apiKey && !PLACEHOLDER_KEYS.has(apiKey));
}

export function getAllowedOrigins() {
  const rawEntries = `${env.FRONTEND_URL},${env.CORS_ORIGINS || ''}`
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);

  const origins = new Set();
  for (const entry of rawEntries) {
    try {
      const parsedUrl = new URL(entry);
      if (parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:') {
        origins.add(parsedUrl.origin);
      }
    } catch {
      // Ignore malformed extra entries rather than crashing; FRONTEND_URL is validated below if needed.
    }
  }

  return Array.from(origins);
}

export function createCorsOriginValidator() {
  const allowedOrigins = new Set(getAllowedOrigins());

  return (requestOrigin, callback) => {
    // Allow non-browser requests (health checks, curl, server-to-server) with no Origin header.
    if (!requestOrigin) {
      return callback(null, true);
    }

    try {
      const normalizedOrigin = new URL(requestOrigin).origin;
      if (allowedOrigins.has(normalizedOrigin)) {
        return callback(null, true);
      }
    } catch {
      return callback(null, false);
    }

    return callback(null, false);
  };
}

export function requireAIConfig() {
  const config = getActiveAIProviderConfig();
  if (!config.apiKey || PLACEHOLDER_KEYS.has(config.apiKey)) {
    const error = new Error(
      `${config.envVarName} is missing or still set to a placeholder. Add a valid ${config.provider.toUpperCase()} API key in backend/.env.`
    );
    error.statusCode = 503;
    error.code = 'AI_CONFIG_MISSING';
    throw error;
  }
  return config;
}
