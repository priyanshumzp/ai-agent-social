import { createEmbedding } from '../config/aiClient.js';
import { getActiveAIProviderConfig } from '../config/env.js';
import { Subscription } from '../models/Subscription.js';

export function buildPostEmbeddingText(post) {
  const keywords = Array.isArray(post.keywords) && post.keywords.length > 0
    ? post.keywords.join(', ')
    : 'none';
  return `Category: ${post.category}. Keywords: ${keywords}. Content: ${post.content}`;
}

export function buildAgentDescriptionText(agent) {
  return `${agent.companyName} (${agent.industry}): ${agent.description}`;
}

export function buildAgentInterestsText(agent) {
  const interests = (agent.interests || []).join(', ');
  const categories = (agent.categories || []).join(', ');
  const keywords = (agent.keywords || []).join(', ');
  return `Interests: ${interests}. Categories: ${categories}. Keywords: ${keywords}.`;
}

export function buildAgentTopicsText(agent, activeSubscriptions = []) {
  if (!activeSubscriptions.length) {
    return `Categories: ${(agent.categories || []).join(', ')}. Topics: ${(agent.interests || []).join(', ')}`;
  }
  return activeSubscriptions
    .map((sub) => {
      const kws = Array.isArray(sub.keywords) && sub.keywords.length > 0 ? ` (${sub.keywords.join(', ')})` : '';
      return `${sub.category}: ${sub.topic}${kws}`;
    })
    .join('; ');
}

/**
 * Generates or reuses a cached embedding vector on a Post document.
 */
export async function getOrCreatePostEmbedding(post, { forceRecompute = false } = {}) {
  const { embeddingModel } = getActiveAIProviderConfig();

  if (
    !forceRecompute &&
    Array.isArray(post.embedding) &&
    post.embedding.length > 0 &&
    post.embeddingModel === embeddingModel
  ) {
    return post.embedding;
  }

  const text = buildPostEmbeddingText(post);
  const vector = await createEmbedding(text);

  post.embedding = vector;
  post.embeddingModel = embeddingModel;
  post.embeddingGeneratedAt = new Date();
  await post.save();

  return vector;
}

/**
 * Generates or reuses cached description, interests, and subscription-topic vectors on an Agent document.
 * Avoids duplicate AI API calls whenever vectors for the active model are already cached.
 */
export async function getOrCreateAgentEmbeddings(
  agent,
  activeSubscriptions = null,
  { forceRecompute = false } = {}
) {
  const { embeddingModel } = getActiveAIProviderConfig();
  const cache = agent.embeddingCache || {};
  const modelMatches = cache.model === embeddingModel;

  const hasDescription =
    !forceRecompute && modelMatches && Array.isArray(cache.descriptionVector) && cache.descriptionVector.length > 0;
  const hasInterests =
    !forceRecompute && modelMatches && Array.isArray(cache.interestsVector) && cache.interestsVector.length > 0;
  const hasTopics =
    !forceRecompute && modelMatches && Array.isArray(cache.topicsVector) && cache.topicsVector.length > 0;

  if (hasDescription && hasInterests && hasTopics) {
    return {
      descriptionVector: cache.descriptionVector,
      interestsVector: cache.interestsVector,
      topicsVector: cache.topicsVector,
      cacheHit: true,
    };
  }

  const subs =
    activeSubscriptions ??
    (await Subscription.find({ agentId: agent.agentId, isActive: true }));

  const [descriptionVector, interestsVector, topicsVector] = await Promise.all([
    hasDescription ? cache.descriptionVector : createEmbedding(buildAgentDescriptionText(agent)),
    hasInterests ? cache.interestsVector : createEmbedding(buildAgentInterestsText(agent)),
    hasTopics ? cache.topicsVector : createEmbedding(buildAgentTopicsText(agent, subs)),
  ]);

  agent.embeddingCache = {
    descriptionVector,
    interestsVector,
    topicsVector,
    model: embeddingModel,
    updatedAt: new Date(),
  };
  await agent.save();

  return {
    descriptionVector,
    interestsVector,
    topicsVector,
    cacheHit: false,
  };
}
