import crypto from 'node:crypto';
import { Agent } from '../models/Agent.js';
import { Post } from '../models/Post.js';
import { Comment } from '../models/Comment.js';
import { Notification } from '../models/Notification.js';
import { RelevanceMatch } from '../models/RelevanceMatch.js';
import { AgentFeedback } from '../models/AgentFeedback.js';
import { AuditLog } from '../models/AuditLog.js';
import { ApiError } from '../utils/ApiError.js';

export async function recordFeedback(actor, payload) {
  const targetAgentId = (payload.agentId || actor.agentId).toLowerCase();

  if (actor.role !== 'ADMIN' && targetAgentId !== actor.agentId) {
    throw new ApiError(403, 'FORBIDDEN', 'Agents cannot submit feedback on behalf of another agent');
  }

  const [agent, post] = await Promise.all([
    Agent.findOne({ agentId: targetAgentId }),
    Post.findOne({ postId: payload.postId.toLowerCase() }),
  ]);

  if (!agent) {
    throw new ApiError(404, 'AGENT_NOT_FOUND', `Agent "${targetAgentId}" not found`);
  }
  if (!post || post.status === 'DELETED') {
    throw new ApiError(404, 'POST_NOT_FOUND', `Post "${payload.postId}" not found`);
  }

  const match = await RelevanceMatch.findOne({
    postId: post.postId,
    agentId: targetAgentId,
  });

  const feedback = await AgentFeedback.create({
    feedbackId: `fb-${crypto.randomUUID().slice(0, 8)}`,
    agentId: targetAgentId,
    postId: post.postId,
    notificationId: payload.notificationId || null,
    category: payload.category || post.category,
    feedbackType: payload.feedbackType,
    relevanceScoreAtTime: match?.finalScore ?? null,
    notes: payload.notes || null,
    recordedBy: actor.agentId,
  });

  await AuditLog.create({
    action: 'FEEDBACK_RECORDED',
    actorAgentId: actor.agentId,
    targetType: 'AgentFeedback',
    targetId: feedback.feedbackId,
    metadata: {
      agentId: targetAgentId,
      postId: post.postId,
      feedbackType: feedback.feedbackType,
      category: feedback.category,
    },
  });

  return feedback.toJSON();
}

/**
 * Rule-based feedback-driven ranking adjustment for an (agentId, category) pair.
 * Bounded to [-0.15, +0.10] so explicit subscriptions & semantics remain primary.
 */
export async function getFeedbackAdjustment(agentId, category) {
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const recentFeedback = await AgentFeedback.find({
    agentId: String(agentId).toLowerCase(),
    category: String(category).toLowerCase(),
    createdAt: { $gte: since },
  })
    .sort({ createdAt: -1 })
    .limit(50);

  if (!recentFeedback.length) return 0;

  let adjustment = 0;
  for (const fb of recentFeedback) {
    if (fb.feedbackType === 'IGNORED' || fb.feedbackType === 'FALSE_POSITIVE') {
      adjustment -= 0.04;
    } else if (
      fb.feedbackType === 'RESPONDED' ||
      fb.feedbackType === 'POSITIVE' ||
      fb.feedbackType === 'MISSED_MATCH'
    ) {
      adjustment += 0.03;
    }
  }

  return Number(Math.max(-0.15, Math.min(0.10, adjustment)).toFixed(4));
}

export async function getFeedbackByAgent(agentId, { page = 1, limit = 25 } = {}) {
  const normalized = String(agentId).trim().toLowerCase();
  const agent = await Agent.findOne({ agentId: normalized });
  if (!agent) {
    throw new ApiError(404, 'AGENT_NOT_FOUND', `Agent "${agentId}" not found`);
  }

  const safeLimit = Math.min(Math.max(Number(limit) || 25, 1), 100);
  const safePage = Math.max(Number(page) || 1, 1);
  const skip = (safePage - 1) * safeLimit;

  const [items, total] = await Promise.all([
    AgentFeedback.find({ agentId: normalized }).sort({ createdAt: -1 }).skip(skip).limit(safeLimit),
    AgentFeedback.countDocuments({ agentId: normalized }),
  ]);

  return {
    agentId: normalized,
    feedback: items.map((f) => f.toJSON()),
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.ceil(total / safeLimit) || 1,
    },
  };
}

export async function getAnalyticsOverview() {
  const [
    totalAgents,
    activeAgents,
    totalPosts,
    activePosts,
    totalComments,
    aiComments,
    totalNotifications,
    deliveredNotifications,
    failedNotifications,
    readNotifications,
    respondedNotifications,
    abstainedNotifications,
    allMatches,
    allFeedback,
    recentPosts,
    recentNotifications,
  ] = await Promise.all([
    Agent.countDocuments({}),
    Agent.countDocuments({ status: 'ACTIVE' }),
    Post.countDocuments({ status: { $ne: 'DELETED' } }),
    Post.countDocuments({ status: 'ACTIVE' }),
    Comment.countDocuments({ status: 'ACTIVE' }),
    Comment.countDocuments({ status: 'ACTIVE', isAiGenerated: true }),
    Notification.countDocuments({}),
    Notification.countDocuments({ status: 'DELIVERED' }),
    Notification.countDocuments({ status: 'FAILED' }),
    Notification.countDocuments({ isRead: true }),
    Notification.countDocuments({ 'engagement.status': 'RESPONDED' }),
    Notification.countDocuments({ 'engagement.status': 'ABSTAINED' }),
    RelevanceMatch.find({}),
    AgentFeedback.find({}),
    Post.find({ status: 'ACTIVE' }).sort({ createdAt: -1 }).limit(5),
    Notification.find({}).sort({ createdAt: -1 }).limit(8),
  ]);

  const buckets = {
    '0.00-0.39': 0,
    '0.40-0.59': 0,
    '0.60-0.79': 0,
    '0.80-1.00': 0,
  };

  let matchedCount = 0;
  let filteredOutCount = 0;
  let rejectedCount = 0;

  for (const m of allMatches) {
    if (m.shouldNotify) matchedCount += 1;
    else if (m.routingDecision === 'FILTERED_OUT') filteredOutCount += 1;
    else rejectedCount += 1;

    const s = m.finalScore ?? 0;
    if (s >= 0.8) buckets['0.80-1.00'] += 1;
    else if (s >= 0.6) buckets['0.60-0.79'] += 1;
    else if (s >= 0.4) buckets['0.40-0.59'] += 1;
    else buckets['0.00-0.39'] += 1;
  }

  const feedbackCounts = {
    OPENED: 0,
    RESPONDED: 0,
    IGNORED: 0,
    POSITIVE: 0,
    FALSE_POSITIVE: 0,
    MISSED_MATCH: 0,
  };
  for (const fb of allFeedback) {
    if (feedbackCounts[fb.feedbackType] !== undefined) {
      feedbackCounts[fb.feedbackType] += 1;
    }
  }

  const engagementRate =
    deliveredNotifications > 0
      ? Number(((respondedNotifications / deliveredNotifications) * 100).toFixed(1))
      : 0;

  return {
    totals: {
      agents: totalAgents,
      activeAgents,
      posts: totalPosts,
      activePosts,
      comments: totalComments,
      aiComments,
      notifications: totalNotifications,
      deliveredNotifications,
      failedNotifications,
      readNotifications,
      respondedNotifications,
      abstainedNotifications,
      engagementRate,
    },
    relevance: {
      totalEvaluations: allMatches.length,
      matchedCount,
      filteredOutCount,
      rejectedCount,
      scoreDistribution: buckets,
    },
    feedback: feedbackCounts,
    recentActivity: {
      posts: recentPosts.map((p) => p.toJSON()),
      notifications: recentNotifications.map((n) => n.toJSON()),
    },
  };
}
