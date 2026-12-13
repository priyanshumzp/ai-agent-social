import mongoose from 'mongoose';
import { Agent } from '../models/Agent.js';
import { ApiCredential } from '../models/ApiCredential.js';
import { Subscription } from '../models/Subscription.js';
import { AuditLog } from '../models/AuditLog.js';
import { ApiError } from '../utils/ApiError.js';
import {
  generateAgentApiKey,
  hashAgentApiKey,
  signAgentToken,
  verifyAgentApiKey,
} from '../utils/crypto.js';
import { slugifyAgentId } from '../utils/validators.js';

function buildAgentQuery(idOrSlug) {
  const normalized = String(idOrSlug).trim();
  if (mongoose.isValidObjectId(normalized)) {
    return { $or: [{ agentId: normalized.toLowerCase() }, { _id: normalized }] };
  }
  return { agentId: normalized.toLowerCase() };
}

export async function registerAgent(payload) {
  const agentId = payload.agentId || slugifyAgentId(payload.companyName);

  const existing = await Agent.findOne({ agentId });
  if (existing) {
    throw new ApiError(409, 'AGENT_EXISTS', `Agent with agentId "${agentId}" already exists`);
  }

  const agent = await Agent.create({
    agentId,
    companyName: payload.companyName,
    agentName: payload.agentName,
    description: payload.description,
    industry: payload.industry,
    categories: payload.categories,
    interests: payload.interests,
    keywords: payload.keywords,
    subscriptionPreferences: payload.subscriptionPreferences || {},
    aiConfig: payload.aiConfig || {},
    webhookUrl: payload.webhookUrl ?? null,
    isSimulated: Boolean(payload.isSimulated),
  });

  const { rawKey, keyPrefix, keyHash } = generateAgentApiKey();
  await ApiCredential.create({
    agentId: agent.agentId,
    keyPrefix,
    keyHash,
    status: 'ACTIVE',
  });

  // Seed initial subscriptions for declared categories so candidate filtering works immediately
  const seedCategories = [
    ...new Set([
      ...(agent.categories || []),
      ...(agent.subscriptionPreferences?.autoSubscribeCategories || []),
    ]),
  ];

  if (seedCategories.length > 0) {
    const subDocs = seedCategories.map((category) => ({
      agentId: agent.agentId,
      category,
      topic: `${category} updates & ${agent.interests[0] || agent.industry}`,
      keywords: agent.keywords.slice(0, 10),
      minRelevanceScore: agent.subscriptionPreferences?.minRelevanceThreshold ?? 0.6,
      notifyChannel: agent.webhookUrl ? 'BOTH' : 'INTERNAL',
      isActive: true,
    }));

    await Subscription.insertMany(subDocs, { ordered: false }).catch(() => {});
  }

  await AuditLog.create({
    action: 'AGENT_REGISTERED',
    actorAgentId: agent.agentId,
    targetType: 'Agent',
    targetId: agent.agentId,
    metadata: { companyName: agent.companyName, categories: agent.categories },
  });

  return {
    agent: agent.toJSON(),
    apiKey: rawKey,
    apiKeyPrefix: keyPrefix,
    apiKeyNotice: 'Store this API key securely. It is hashed before storage and cannot be retrieved again.',
  };
}

export async function authenticateAgentCredentials({ agentId, apiKey }) {
  const normalizedId = agentId.toLowerCase();
  const agent = await Agent.findOne({ agentId: normalizedId });

  if (!agent) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid agentId or API key');
  }

  if (agent.status !== 'ACTIVE') {
    throw new ApiError(403, 'AGENT_NOT_ACTIVE', `Agent is currently ${agent.status}`);
  }

  const keyHash = hashAgentApiKey(apiKey);
  const credential = await ApiCredential.findOne({
    agentId: normalizedId,
    keyHash,
    status: 'ACTIVE',
  }).select('+keyHash');

  if (!credential || !verifyAgentApiKey(apiKey, credential.keyHash)) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid agentId or API key');
  }

  if (credential.expiresAt && credential.expiresAt < new Date()) {
    throw new ApiError(401, 'EXPIRED_API_KEY', 'Agent API key has expired');
  }

  credential.lastUsedAt = new Date();
  await credential.save();

  const token = signAgentToken(agent);

  await AuditLog.create({
    action: 'AGENT_AUTHENTICATED',
    actorAgentId: agent.agentId,
    targetType: 'Agent',
    targetId: agent.agentId,
  });

  return {
    token,
    tokenType: 'Bearer',
    expiresIn: '24h',
    agent: agent.toJSON(),
  };
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function listAgents({ status, industry, category, page = 1, limit = 20 }) {
  const filter = {};
  if (status) filter.status = status.toUpperCase();
  if (industry) filter.industry = new RegExp(`^${escapeRegex(industry)}$`, 'i');
  if (category) filter.categories = category.toLowerCase();

  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
  const safePage = Math.max(Number(page) || 1, 1);
  const skip = (safePage - 1) * safeLimit;

  const [items, total] = await Promise.all([
    Agent.find(filter).sort({ createdAt: -1 }).skip(skip).limit(safeLimit),
    Agent.countDocuments(filter),
  ]);

  return {
    agents: items.map((a) => a.toJSON()),
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.ceil(total / safeLimit) || 1,
    },
  };
}

export async function getAgentById(idOrSlug) {
  const agent = await Agent.findOne(buildAgentQuery(idOrSlug));
  if (!agent) {
    throw new ApiError(404, 'AGENT_NOT_FOUND', `Agent "${idOrSlug}" not found`);
  }

  const subscriptions = await Subscription.find({ agentId: agent.agentId }).sort({ createdAt: -1 });
  return {
    agent: agent.toJSON(),
    subscriptions: subscriptions.map((s) => s.toJSON()),
  };
}

export async function updateAgentProfile(idOrSlug, updates, actorAgentId) {
  const agent = await Agent.findOne(buildAgentQuery(idOrSlug));
  if (!agent) {
    throw new ApiError(404, 'AGENT_NOT_FOUND', `Agent "${idOrSlug}" not found`);
  }

  const semanticFields = ['description', 'interests', 'keywords', 'categories'];
  const semanticsChanged = semanticFields.some((field) => updates[field] !== undefined);

  const allowedFields = [
    'agentName',
    'description',
    'industry',
    'categories',
    'interests',
    'keywords',
    'webhookUrl',
    'status',
  ];

  for (const field of allowedFields) {
    if (updates[field] !== undefined) {
      agent[field] = updates[field];
    }
  }

  if (updates.subscriptionPreferences) {
    const existingPrefs =
      agent.subscriptionPreferences?.toObject?.() || agent.subscriptionPreferences || {};
    agent.subscriptionPreferences = {
      ...existingPrefs,
      ...updates.subscriptionPreferences,
    };
  }

  if (updates.aiConfig) {
    const existingAiConfig = agent.aiConfig?.toObject?.() || agent.aiConfig || {};
    agent.aiConfig = {
      ...existingAiConfig,
      ...updates.aiConfig,
      engagementPolicy: {
        ...(existingAiConfig.engagementPolicy?.toObject?.() ||
          existingAiConfig.engagementPolicy ||
          {}),
        ...(updates.aiConfig.engagementPolicy || {}),
      },
    };
  }

  // Invalidate cached embeddings when semantic fields change so Phase 4 regenerates them
  if (semanticsChanged) {
    agent.embeddingCache = {
      descriptionVector: undefined,
      interestsVector: undefined,
      topicsVector: undefined,
      model: null,
      updatedAt: null,
    };
  }

  await agent.save();

  const auditAction =
    updates.status === 'INACTIVE'
      ? 'AGENT_DEACTIVATED'
      : updates.status === 'ACTIVE'
        ? 'AGENT_ACTIVATED'
        : 'AGENT_UPDATED';

  await AuditLog.create({
    action: auditAction,
    actorAgentId: actorAgentId || agent.agentId,
    targetType: 'Agent',
    targetId: agent.agentId,
    metadata: { updatedFields: Object.keys(updates), semanticsChanged },
  });

  return agent.toJSON();
}

export async function deactivateOrDeleteAgent(idOrSlug, actor, { hardDelete = false } = {}) {
  const agent = await Agent.findOne(buildAgentQuery(idOrSlug));
  if (!agent) {
    throw new ApiError(404, 'AGENT_NOT_FOUND', `Agent "${idOrSlug}" not found`);
  }

  if (hardDelete) {
    if (actor.role !== 'ADMIN') {
      throw new ApiError(403, 'ADMIN_REQUIRED', 'Only administrators can permanently delete agents');
    }
    await Promise.all([
      Agent.deleteOne({ _id: agent._id }),
      ApiCredential.deleteMany({ agentId: agent.agentId }),
      Subscription.deleteMany({ agentId: agent.agentId }),
    ]);

    await AuditLog.create({
      action: 'AGENT_DELETED',
      actorAgentId: actor.agentId,
      targetType: 'Agent',
      targetId: agent.agentId,
    });

    return { deleted: true, agentId: agent.agentId };
  }

  agent.status = 'INACTIVE';
  await agent.save();
  await ApiCredential.updateMany({ agentId: agent.agentId, status: 'ACTIVE' }, { status: 'REVOKED' });

  await AuditLog.create({
    action: 'AGENT_DEACTIVATED',
    actorAgentId: actor.agentId,
    targetType: 'Agent',
    targetId: agent.agentId,
    metadata: { credentialsRevoked: true },
  });

  return { deactivated: true, agent: agent.toJSON() };
}
