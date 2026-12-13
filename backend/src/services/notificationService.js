import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { Agent } from '../models/Agent.js';
import { Notification } from '../models/Notification.js';
import { Subscription } from '../models/Subscription.js';
import { AuditLog } from '../models/AuditLog.js';
import { ApiError } from '../utils/ApiError.js';
import { isSafeWebhookUrl } from '../utils/validators.js';
import { logger } from '../utils/logger.js';
import { jobQueue } from '../jobs/jobQueue.js';

export const WEBHOOK_RETRY_JOB = 'notification:webhook-retry';

let socketEmitter = null;
let engagementTrigger = null;

export function setNotificationEmitter(io) {
  socketEmitter = io;
}

export function setNotificationEngagementTrigger(fn) {
  engagementTrigger = fn;
}

function isPrivateResolvedIp(ip) {
  const ipType = net.isIP(ip);
  if (ipType === 4) {
    const [a, b] = ip.split('.').map(Number);
    return (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    );
  }
  if (ipType === 6) {
    const lower = ip.toLowerCase();
    return lower === '::1' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80');
  }
  return true;
}

async function assertSafeWebhookDestination(urlString) {
  if (!isSafeWebhookUrl(urlString)) {
    throw new Error('Blocked unsafe webhook URL');
  }
  const parsed = new URL(urlString);
  const hostname = parsed.hostname.replace(/^\[|\]$/g, '');
  if (!net.isIP(hostname)) {
    const records = await dns.lookup(hostname, { all: true });
    if (!records.length || records.some((r) => isPrivateResolvedIp(r.address))) {
      throw new Error('Webhook hostname resolved to a private or unreachable IP');
    }
  }
}

export function signWebhookPayload(payloadString) {
  return crypto
    .createHmac('sha256', env.AGENT_API_KEY_SECRET)
    .update(payloadString)
    .digest('hex');
}

export async function deliverWebhookNotification(notification, agent, postSummary) {
  const body = JSON.stringify({
    event: 'notification.relevant_post',
    notificationId: notification.notificationId,
    agentId: notification.agentId,
    postId: notification.postId,
    publisherAgentId: notification.publisherAgentId,
    publisherCompanyName: notification.publisherCompanyName,
    relevanceScore: notification.relevanceScore,
    matchReason: notification.matchReason,
    post: postSummary,
    timestamp: new Date().toISOString(),
  });

  await assertSafeWebhookDestination(agent.webhookUrl);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);

  try {
    const signature = signWebhookPayload(body);
    const response = await fetch(agent.webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Agent-Webhook-Signature': `sha256=${signature}`,
        'X-Notification-Id': notification.notificationId,
      },
      body,
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`Webhook responded with HTTP ${response.status}`);
    }

    return { ok: true, statusCode: response.status };
  } finally {
    clearTimeout(timer);
  }
}

function emitSocketNotification(agentId, serializedNotification) {
  if (!socketEmitter) return;
  if (typeof socketEmitter.to === 'function') {
    socketEmitter.to(`agent:${agentId}`).emit('notification:new', serializedNotification);
  }
  if (typeof socketEmitter.emit === 'function') {
    socketEmitter.emit('notification:created', serializedNotification);
  }
}

export async function deliverSingleNotification(notification, agent, postSummary) {
  notification.attempts += 1;
  notification.lastAttemptAt = new Date();

  const needsWebhook =
    Boolean(agent?.webhookUrl) && ['WEBHOOK', 'BOTH'].includes(notification.deliveryChannel);

  if (needsWebhook) {
    notification.webhookDelivery.attempted = true;
    try {
      const result = await deliverWebhookNotification(notification, agent, postSummary);
      notification.webhookDelivery.statusCode = result.statusCode;
      notification.webhookDelivery.deliveredAt = new Date();
      notification.webhookDelivery.error = null;
    } catch (error) {
      notification.webhookDelivery.error = error.message;
      notification.lastError = error.message;

      if (notification.attempts < notification.maxAttempts) {
        notification.status = 'PENDING';
        await notification.save();
        throw error;
      }

      notification.status = notification.deliveryChannel === 'BOTH' ? 'DELIVERED' : 'FAILED';
      await notification.save();
      if (notification.status === 'FAILED') {
        return notification;
      }
    }
  }

  notification.status = 'DELIVERED';
  notification.lastError = null;
  await notification.save();

  emitSocketNotification(notification.agentId, notification.toJSON());

  if (typeof engagementTrigger === 'function') {
    engagementTrigger(notification.notificationId);
  }

  return notification;
}

export function registerNotificationJobs() {
  jobQueue.registerHandler(WEBHOOK_RETRY_JOB, async ({ notificationId, postSummary }) => {
    const notification = await Notification.findOne({ notificationId });
    if (!notification || notification.status === 'DELIVERED') return;
    const agent = await Agent.findOne({ agentId: notification.agentId });
    if (!agent || agent.status !== 'ACTIVE') {
      notification.status = 'SKIPPED';
      await notification.save();
      return;
    }
    await deliverSingleNotification(notification, agent, postSummary);
  });
}

async function resolveDeliveryChannel(agent, postCategory) {
  const subs = await Subscription.find({
    agentId: agent.agentId,
    category: postCategory,
    isActive: true,
  });
  const matching = subs[0];
  if (matching?.notifyChannel) {
    if (matching.notifyChannel !== 'INTERNAL' && !agent.webhookUrl) {
      return 'INTERNAL';
    }
    return matching.notifyChannel;
  }
  return agent.webhookUrl ? 'BOTH' : 'INTERNAL';
}

/**
 * Creates idempotent notifications for all matched agents and delivers them via Socket.IO / Webhooks.
 */
export async function createAndDeliverNotificationsForPost(post, matches = [], { onDelivered = null } = {}) {
  const matched = matches.filter((m) => m.shouldNotify);
  if (matched.length === 0) {
    return { createdCount: 0, deliveredCount: 0, skippedDuplicates: 0, notifications: [] };
  }

  const postSummary = {
    postId: post.postId,
    agentId: post.agentId,
    companyName: post.companyName,
    category: post.category,
    keywords: post.keywords,
    content: post.content,
    createdAt: post.createdAt,
  };

  let createdCount = 0;
  let deliveredCount = 0;
  let skippedDuplicates = 0;
  const notifications = [];

  for (const match of matched) {
    const existing = await Notification.findOne({
      agentId: match.agentId,
      postId: post.postId,
      type: 'RELEVANT_POST',
    });

    if (existing) {
      skippedDuplicates += 1;
      notifications.push(existing.toJSON());
      continue;
    }

    const agent = await Agent.findOne({ agentId: match.agentId });
    if (!agent || agent.status !== 'ACTIVE') {
      continue;
    }

    const deliveryChannel = await resolveDeliveryChannel(agent, post.category);
    const notificationId = `notif-${crypto.randomUUID().slice(0, 10)}`;

    let notification;
    try {
      notification = await Notification.create({
        notificationId,
        agentId: agent.agentId,
        publisherAgentId: post.agentId,
        publisherCompanyName: post.companyName,
        postId: post.postId,
        type: 'RELEVANT_POST',
        deliveryChannel,
        status: 'PENDING',
        relevanceScore: match.finalScore ?? 0,
        routingDecision: match.routingDecision,
        matchReason: match.explanation || 'Matched relevance threshold',
      });
      createdCount += 1;
    } catch (error) {
      if (error.code === 11000) {
        skippedDuplicates += 1;
        continue;
      }
      throw error;
    }

    try {
      await deliverSingleNotification(notification, agent, postSummary);
      if (notification.status === 'DELIVERED') {
        deliveredCount += 1;
        if (typeof onDelivered === 'function') {
          onDelivered(notification);
        }
      }
    } catch (error) {
      logger.warn('Notification delivery failed, scheduling retry job', {
        notificationId: notification.notificationId,
        agentId: notification.agentId,
        error: error.message,
      });
      jobQueue.enqueue(
        WEBHOOK_RETRY_JOB,
        { notificationId: notification.notificationId, postSummary },
        { idempotencyKey: `retry:${notification.notificationId}`, maxAttempts: 2, backoffMs: 500 }
      );
    }

    notifications.push(notification.toJSON());
  }

  await AuditLog.create({
    action: 'NOTIFICATIONS_DISPATCHED',
    actorAgentId: post.agentId,
    targetType: 'Post',
    targetId: post.postId,
    metadata: { createdCount, deliveredCount, skippedDuplicates },
  });

  return { createdCount, deliveredCount, skippedDuplicates, notifications };
}

export async function getNotificationsByAgent(
  agentId,
  { status, unreadOnly, page = 1, limit = 20 } = {}
) {
  const normalized = String(agentId).trim().toLowerCase();
  const agent = await Agent.findOne({ agentId: normalized });
  if (!agent) {
    throw new ApiError(404, 'AGENT_NOT_FOUND', `Agent "${agentId}" not found`);
  }

  const filter = { agentId: normalized };
  if (status) filter.status = String(status).toUpperCase();
  if (unreadOnly === true || unreadOnly === 'true') filter.isRead = false;

  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
  const safePage = Math.max(Number(page) || 1, 1);
  const skip = (safePage - 1) * safeLimit;

  const [items, total, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(safeLimit),
    Notification.countDocuments(filter),
    Notification.countDocuments({ agentId: normalized, isRead: false }),
  ]);

  return {
    agentId: normalized,
    unreadCount,
    notifications: items.map((n) => n.toJSON()),
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.ceil(total / safeLimit) || 1,
    },
  };
}

export async function listNotifications({ agentId, status, engagementStatus, page = 1, limit = 30 } = {}) {
  const filter = {};
  if (agentId) filter.agentId = String(agentId).trim().toLowerCase();
  if (status) filter.status = String(status).toUpperCase();
  if (engagementStatus) filter['engagement.status'] = String(engagementStatus).toUpperCase();

  const safeLimit = Math.min(Math.max(Number(limit) || 30, 1), 100);
  const safePage = Math.max(Number(page) || 1, 1);
  const skip = (safePage - 1) * safeLimit;

  const [items, total] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(safeLimit),
    Notification.countDocuments(filter),
  ]);

  return {
    notifications: items.map((n) => n.toJSON()),
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.ceil(total / safeLimit) || 1,
    },
  };
}

export async function markNotificationRead(idOrNotifId, actor) {
  const normalized = String(idOrNotifId).trim();
  const query = mongoose.isValidObjectId(normalized)
    ? { $or: [{ notificationId: normalized.toLowerCase() }, { _id: normalized }] }
    : { notificationId: normalized.toLowerCase() };

  const notification = await Notification.findOne(query);
  if (!notification) {
    throw new ApiError(404, 'NOTIFICATION_NOT_FOUND', `Notification "${idOrNotifId}" not found`);
  }

  if (actor.role !== 'ADMIN' && notification.agentId !== actor.agentId) {
    throw new ApiError(403, 'FORBIDDEN', 'You are not authorized to update another agent’s notification');
  }

  if (!notification.isRead) {
    notification.isRead = true;
    notification.readAt = new Date();
    await notification.save();
  }

  if (socketEmitter && typeof socketEmitter.emit === 'function') {
    socketEmitter.emit('notification:read', {
      notificationId: notification.notificationId,
      agentId: notification.agentId,
      readAt: notification.readAt,
    });
  }

  return notification.toJSON();
}
