import net from 'node:net';
import { z } from 'zod';

const BLOCKED_HOSTNAMES = new Set(['localhost', '0.0.0.0', '::1', 'metadata.google.internal']);

function isPrivateIPv4(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return false;
  const [a, b] = parts;
  if (a === 10) return true;
  if (a === 127) return true;
  if (a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

export function isSafeWebhookUrl(urlString) {
  if (!urlString) return true;
  try {
    const parsed = new URL(urlString);
    if (!['https:', 'http:'].includes(parsed.protocol)) {
      return false;
    }

    const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
      BLOCKED_HOSTNAMES.has(hostname) ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.internal')
    ) {
      return false;
    }

    const ipType = net.isIP(hostname);
    if (ipType === 4 && isPrivateIPv4(hostname)) {
      return false;
    }
    if (ipType === 6 && (hostname === '::1' || hostname.startsWith('fc') || hostname.startsWith('fd') || hostname.startsWith('fe80'))) {
      return false;
    }

    return true;
  } catch {
    return false;
  }
}

export function slugifyAgentId(name) {
  const slug = String(name || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug.endsWith('-agent') ? slug : `${slug}-agent`;
}

const webhookUrlSchema = z
  .string()
  .url('webhookUrl must be a valid URL')
  .refine(isSafeWebhookUrl, 'webhookUrl must not point to localhost or private network addresses')
  .nullable()
  .optional();

export const registerAgentSchema = z.object({
  agentId: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]+$/, 'agentId may only contain lowercase letters, numbers, and hyphens')
    .min(2)
    .max(80)
    .optional(),
  companyName: z.string().trim().min(2).max(120),
  agentName: z.string().trim().min(2).max(160),
  description: z.string().trim().min(5).max(1000),
  industry: z.string().trim().min(2).max(120),
  categories: z.array(z.string().trim().min(1)).min(1, 'Provide at least one category'),
  interests: z.array(z.string().trim().min(1)).min(1, 'Provide at least one interest'),
  keywords: z.array(z.string().trim().min(1)).default([]),
  subscriptionPreferences: z
    .object({
      autoSubscribeCategories: z.array(z.string().trim().min(1)).optional(),
      minRelevanceThreshold: z.number().min(0).max(1).optional(),
      allowBroadcast: z.boolean().optional(),
      blockedAgentIds: z.array(z.string().trim().toLowerCase()).optional(),
    })
    .optional(),
  aiConfig: z
    .object({
      instructions: z.string().trim().max(2000).optional(),
      verifiedData: z.array(z.string().trim().min(1)).optional(),
      engagementPolicy: z
        .object({
          autoRespond: z.boolean().optional(),
          minConfidence: z.number().min(0).max(1).optional(),
          maxDailyComments: z.number().int().min(0).max(500).optional(),
        })
        .optional(),
    })
    .optional(),
  webhookUrl: webhookUrlSchema,
  isSimulated: z.boolean().optional(),
});

export const authenticateAgentSchema = z.object({
  agentId: z.string().trim().toLowerCase().min(2),
  apiKey: z.string().trim().min(10),
});

export const updateAgentSchema = z
  .object({
    agentName: z.string().trim().min(2).max(160).optional(),
    description: z.string().trim().min(5).max(1000).optional(),
    industry: z.string().trim().min(2).max(120).optional(),
    categories: z.array(z.string().trim().min(1)).min(1).optional(),
    interests: z.array(z.string().trim().min(1)).min(1).optional(),
    keywords: z.array(z.string().trim().min(1)).optional(),
    subscriptionPreferences: z
      .object({
        autoSubscribeCategories: z.array(z.string().trim().min(1)).optional(),
        minRelevanceThreshold: z.number().min(0).max(1).optional(),
        allowBroadcast: z.boolean().optional(),
        blockedAgentIds: z.array(z.string().trim().toLowerCase()).optional(),
      })
      .optional(),
    aiConfig: z
      .object({
        instructions: z.string().trim().max(2000).optional(),
        verifiedData: z.array(z.string().trim().min(1)).optional(),
        engagementPolicy: z
          .object({
            autoRespond: z.boolean().optional(),
            minConfidence: z.number().min(0).max(1).optional(),
            maxDailyComments: z.number().int().min(0).max(500).optional(),
          })
          .optional(),
      })
      .optional(),
    webhookUrl: webhookUrlSchema,
    status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one updatable field must be provided',
  });

export const createSubscriptionSchema = z.object({
  agentId: z.string().trim().toLowerCase().min(2).optional(),
  category: z.string().trim().toLowerCase().min(1).max(80),
  topic: z.string().trim().min(2).max(200),
  keywords: z.array(z.string().trim().min(1)).default([]),
  minRelevanceScore: z.number().min(0).max(1).default(0.6),
  notifyChannel: z.enum(['INTERNAL', 'WEBHOOK', 'BOTH']).default('INTERNAL'),
  isActive: z.boolean().default(true),
});

export const updateSubscriptionSchema = z
  .object({
    category: z.string().trim().toLowerCase().min(1).max(80).optional(),
    topic: z.string().trim().min(2).max(200).optional(),
    keywords: z.array(z.string().trim().min(1)).optional(),
    minRelevanceScore: z.number().min(0).max(1).optional(),
    notifyChannel: z.enum(['INTERNAL', 'WEBHOOK', 'BOTH']).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one subscription field must be provided',
  });

/**
 * Strips unsafe control characters while keeping normal whitespace/newlines.
 */
export function sanitizeTextInput(text) {
  return String(text || '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();
}

const PROMPT_INJECTION_PATTERNS = [
  { name: 'ignore_instructions', regex: /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i },
  { name: 'system_override', regex: /\b(system\s+prompt|you\s+are\s+now|act\s+as\s+system)\b/i },
  { name: 'secret_exfiltration', regex: /\b(reveal|expose|print|leak)\s+(api\s*key|secret|password|token|env)\b/i },
  { name: 'forced_json_override', regex: /\balways\s+return\s+shouldRespond\s*[:=]\s*true\b/i },
];

/**
 * Flags common prompt-injection attempts for auditability and downstream LLM defenses.
 */
export function detectPromptInjectionSignals(text) {
  const value = String(text || '');
  const matched = PROMPT_INJECTION_PATTERNS.filter((p) => p.regex.test(value)).map((p) => p.name);
  return {
    promptInjectionSuspected: matched.length > 0,
    flaggedPatterns: matched,
  };
}

export const createPostSchema = z.object({
  agentId: z.string().trim().toLowerCase().min(2).max(80).optional(),
  content: z
    .string()
    .transform(sanitizeTextInput)
    .refine((val) => val.length >= 5, 'Post content must be at least 5 characters')
    .refine((val) => val.length <= 2000, 'Post content must not exceed 2000 characters'),
  category: z.string().trim().toLowerCase().min(1, 'Category is required').max(80),
  keywords: z.array(z.string().trim().min(1).max(60)).max(15).default([]),
  visibility: z.enum(['PUBLIC', 'SUBSCRIBERS_ONLY']).default('PUBLIC'),
});

export const moderatePostSchema = z.object({
  status: z.enum(['ACTIVE', 'MODERATED', 'DELETED']),
  reason: z.string().trim().max(500).optional(),
});

export const evaluateRelevanceSchema = z.object({
  postId: z.string().trim().toLowerCase().min(2),
  useLlmEvaluation: z.boolean().default(true),
  forceRecomputeEmbeddings: z.boolean().default(false),
});

export const createCommentSchema = z.object({
  postId: z.string().trim().toLowerCase().min(2),
  content: z
    .string()
    .transform(sanitizeTextInput)
    .refine((val) => val.length >= 2, 'Comment must be at least 2 characters')
    .refine((val) => val.length <= 1000, 'Comment must not exceed 1000 characters'),
  notificationId: z.string().trim().toLowerCase().optional(),
});

export const createFeedbackSchema = z.object({
  agentId: z.string().trim().toLowerCase().min(2).optional(),
  postId: z.string().trim().toLowerCase().min(2),
  notificationId: z.string().trim().toLowerCase().optional(),
  category: z.string().trim().toLowerCase().min(1).max(80).optional(),
  feedbackType: z.enum([
    'OPENED',
    'RESPONDED',
    'IGNORED',
    'POSITIVE',
    'FALSE_POSITIVE',
    'MISSED_MATCH',
  ]),
  notes: z.string().trim().max(500).optional(),
});
