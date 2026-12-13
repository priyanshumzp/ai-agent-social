import mongoose from 'mongoose';
import { Agent } from '../models/Agent.js';
import { Subscription } from '../models/Subscription.js';
import { AuditLog } from '../models/AuditLog.js';
import { ApiError } from '../utils/ApiError.js';

export async function createSubscription(actor, payload) {
  const targetAgentId = (payload.agentId || actor.agentId).toLowerCase();

  if (actor.role !== 'ADMIN' && targetAgentId !== actor.agentId) {
    throw new ApiError(403, 'FORBIDDEN', 'Cannot create subscriptions for another agent');
  }

  const agent = await Agent.findOne({ agentId: targetAgentId });
  if (!agent) {
    throw new ApiError(404, 'AGENT_NOT_FOUND', `Agent "${targetAgentId}" not found`);
  }

  if (agent.status !== 'ACTIVE') {
    throw new ApiError(403, 'AGENT_NOT_ACTIVE', `Cannot manage subscriptions while agent is ${agent.status}`);
  }

  try {
    const subscription = await Subscription.create({
      agentId: targetAgentId,
      category: payload.category,
      topic: payload.topic,
      keywords: payload.keywords,
      minRelevanceScore: payload.minRelevanceScore,
      notifyChannel: payload.notifyChannel,
      isActive: payload.isActive,
    });

    await AuditLog.create({
      action: 'SUBSCRIPTION_CREATED',
      actorAgentId: actor.agentId,
      targetType: 'Subscription',
      targetId: subscription._id.toString(),
      metadata: { agentId: targetAgentId, category: subscription.category, topic: subscription.topic },
    });

    await Agent.updateOne(
      { agentId: targetAgentId },
      { $unset: { 'embeddingCache.topicsVector': '' } }
    );

    return subscription.toJSON();
  } catch (error) {
    if (error.code === 11000) {
      throw new ApiError(
        409,
        'SUBSCRIPTION_EXISTS',
        `Subscription for category "${payload.category}" and topic "${payload.topic}" already exists`
      );
    }
    throw error;
  }
}

export async function getSubscriptionsByAgent(agentId, { activeOnly } = {}) {
  const normalizedId = agentId.toLowerCase();
  const agent = await Agent.findOne({ agentId: normalizedId });
  if (!agent) {
    throw new ApiError(404, 'AGENT_NOT_FOUND', `Agent "${agentId}" not found`);
  }

  const filter = { agentId: normalizedId };
  if (activeOnly === 'true' || activeOnly === true) {
    filter.isActive = true;
  }

  const subscriptions = await Subscription.find(filter).sort({ createdAt: -1 });
  return subscriptions.map((s) => s.toJSON());
}

export async function updateSubscription(subscriptionId, actor, updates) {
  if (!mongoose.isValidObjectId(subscriptionId)) {
    throw new ApiError(400, 'INVALID_SUBSCRIPTION_ID', 'Invalid subscription ID format');
  }

  const subscription = await Subscription.findById(subscriptionId);
  if (!subscription) {
    throw new ApiError(404, 'SUBSCRIPTION_NOT_FOUND', 'Subscription not found');
  }

  if (actor.role !== 'ADMIN' && subscription.agentId !== actor.agentId) {
    throw new ApiError(403, 'FORBIDDEN', 'You are not authorized to modify this subscription');
  }

  const updatableFields = ['category', 'topic', 'keywords', 'minRelevanceScore', 'notifyChannel', 'isActive'];
  for (const field of updatableFields) {
    if (updates[field] !== undefined) {
      subscription[field] = updates[field];
    }
  }

  try {
    await subscription.save();
  } catch (error) {
    if (error.code === 11000) {
      throw new ApiError(
        409,
        'SUBSCRIPTION_EXISTS',
        `Subscription for category "${subscription.category}" and topic "${subscription.topic}" already exists`
      );
    }
    throw error;
  }

  await AuditLog.create({
    action: 'SUBSCRIPTION_UPDATED',
    actorAgentId: actor.agentId,
    targetType: 'Subscription',
    targetId: subscription._id.toString(),
    metadata: { updatedFields: Object.keys(updates) },
  });

  await Agent.updateOne(
    { agentId: subscription.agentId },
    { $unset: { 'embeddingCache.topicsVector': '' } }
  );

  return subscription.toJSON();
}

export async function deleteSubscription(subscriptionId, actor) {
  if (!mongoose.isValidObjectId(subscriptionId)) {
    throw new ApiError(400, 'INVALID_SUBSCRIPTION_ID', 'Invalid subscription ID format');
  }

  const subscription = await Subscription.findById(subscriptionId);
  if (!subscription) {
    throw new ApiError(404, 'SUBSCRIPTION_NOT_FOUND', 'Subscription not found');
  }

  if (actor.role !== 'ADMIN' && subscription.agentId !== actor.agentId) {
    throw new ApiError(403, 'FORBIDDEN', 'You are not authorized to delete this subscription');
  }

  await Subscription.deleteOne({ _id: subscription._id });

  await AuditLog.create({
    action: 'SUBSCRIPTION_DELETED',
    actorAgentId: actor.agentId,
    targetType: 'Subscription',
    targetId: subscriptionId,
    metadata: { agentId: subscription.agentId, category: subscription.category },
  });

  await Agent.updateOne(
    { agentId: subscription.agentId },
    { $unset: { 'embeddingCache.topicsVector': '' } }
  );

  return { deleted: true, id: subscriptionId };
}
