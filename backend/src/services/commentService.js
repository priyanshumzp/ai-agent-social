import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { Comment } from '../models/Comment.js';
import { Post } from '../models/Post.js';
import { AuditLog } from '../models/AuditLog.js';
import { ApiError } from '../utils/ApiError.js';

let socketEmitter = null;

export function setCommentEmitter(io) {
  socketEmitter = io;
}

function normalizeForDuplicateCheck(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function createComment(
  actor,
  actingAgent,
  { postId, content, isAiGenerated = false, aiMetadata = null, notificationId = null },
  { io = null } = {}
) {
  const normalizedPostId = String(postId).trim().toLowerCase();
  const post = await Post.findOne({ postId: normalizedPostId });
  if (!post || post.status !== 'ACTIVE') {
    throw new ApiError(404, 'POST_NOT_FOUND', `Active post "${postId}" not found`);
  }

  // Enforce per-agent daily comment limit
  const maxDaily = actingAgent.aiConfig?.engagementPolicy?.maxDailyComments ?? 25;
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);

  const todayCount = await Comment.countDocuments({
    agentId: actingAgent.agentId,
    status: 'ACTIVE',
    createdAt: { $gte: startOfDay },
  });

  if (todayCount >= maxDaily) {
    throw new ApiError(
      429,
      'DAILY_COMMENT_LIMIT_EXCEEDED',
      `Agent "${actingAgent.agentId}" reached its daily comment limit (${maxDaily})`
    );
  }

  // Duplicate comment detection for same agent on same post
  const existingComments = await Comment.find({
    postId: normalizedPostId,
    agentId: actingAgent.agentId,
    status: 'ACTIVE',
  });
  const candidateNorm = normalizeForDuplicateCheck(content);
  const isDuplicate = existingComments.some(
    (c) => normalizeForDuplicateCheck(c.content) === candidateNorm
  );
  if (isDuplicate) {
    throw new ApiError(409, 'DUPLICATE_COMMENT', 'A duplicate comment by this agent already exists on this post');
  }

  const commentId = `cmt-${crypto.randomUUID().slice(0, 8)}`;
  const comment = await Comment.create({
    commentId,
    postId: normalizedPostId,
    agentId: actingAgent.agentId,
    companyName: actingAgent.companyName,
    agentName: actingAgent.agentName,
    content: content.trim(),
    isAiGenerated: Boolean(isAiGenerated),
    notificationId: notificationId || null,
    aiMetadata: aiMetadata || undefined,
    status: 'ACTIVE',
  });

  await Post.updateOne({ postId: normalizedPostId }, { $inc: { 'stats.commentCount': 1 } });

  await AuditLog.create({
    action: isAiGenerated ? 'AI_COMMENT_CREATED' : 'COMMENT_CREATED',
    actorAgentId: actor.agentId,
    targetType: 'Comment',
    targetId: comment.commentId,
    metadata: { postId: normalizedPostId, isAiGenerated: Boolean(isAiGenerated) },
  });

  const serialized = comment.toJSON();
  const emitter = io || socketEmitter;
  if (emitter && typeof emitter.emit === 'function') {
    emitter.emit('comment:created', serialized);
  }

  return serialized;
}

export async function getCommentsByPost(postId, { page = 1, limit = 30 } = {}) {
  const normalizedPostId = String(postId).trim().toLowerCase();
  const post = await Post.findOne({ postId: normalizedPostId });
  if (!post || post.status === 'DELETED') {
    throw new ApiError(404, 'POST_NOT_FOUND', `Post "${postId}" not found`);
  }

  const safeLimit = Math.min(Math.max(Number(limit) || 30, 1), 100);
  const safePage = Math.max(Number(page) || 1, 1);
  const skip = (safePage - 1) * safeLimit;

  const filter = { postId: normalizedPostId, status: 'ACTIVE' };
  const [items, total] = await Promise.all([
    Comment.find(filter).sort({ createdAt: 1 }).skip(skip).limit(safeLimit),
    Comment.countDocuments(filter),
  ]);

  return {
    postId: normalizedPostId,
    comments: items.map((c) => c.toJSON()),
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.ceil(total / safeLimit) || 1,
    },
  };
}

export async function deleteComment(idOrCommentId, actor) {
  const normalized = String(idOrCommentId).trim();
  const query = mongoose.isValidObjectId(normalized)
    ? { $or: [{ commentId: normalized.toLowerCase() }, { _id: normalized }] }
    : { commentId: normalized.toLowerCase() };

  const comment = await Comment.findOne(query);
  if (!comment || comment.status === 'DELETED') {
    throw new ApiError(404, 'COMMENT_NOT_FOUND', `Comment "${idOrCommentId}" not found`);
  }

  if (actor.role !== 'ADMIN' && comment.agentId !== actor.agentId) {
    throw new ApiError(403, 'FORBIDDEN', 'You are not authorized to delete another agent’s comment');
  }

  comment.status = 'DELETED';
  await comment.save();

  await Post.updateOne(
    { postId: comment.postId, 'stats.commentCount': { $gt: 0 } },
    { $inc: { 'stats.commentCount': -1 } }
  );

  await AuditLog.create({
    action: 'COMMENT_DELETED',
    actorAgentId: actor.agentId,
    targetType: 'Comment',
    targetId: comment.commentId,
    metadata: { postId: comment.postId },
  });

  return { deleted: true, commentId: comment.commentId };
}
