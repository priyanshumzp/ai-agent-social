import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { Agent } from '../models/Agent.js';
import { Post } from '../models/Post.js';
import { AuditLog } from '../models/AuditLog.js';
import { ApiError } from '../utils/ApiError.js';
import { detectPromptInjectionSignals } from '../utils/validators.js';
import { enqueuePostProcessing } from '../jobs/postProcessor.js';

function buildPostQuery(idOrPostId) {
  const normalized = String(idOrPostId).trim();
  if (mongoose.isValidObjectId(normalized)) {
    return { $or: [{ postId: normalized.toLowerCase() }, { _id: normalized }] };
  }
  return { postId: normalized.toLowerCase() };
}

export async function createPost(actor, actingAgent, payload, { io = null } = {}) {
  let publisherAgent = actingAgent;

  if (payload.agentId && payload.agentId !== actor.agentId) {
    if (actor.role !== 'ADMIN') {
      throw new ApiError(
        403,
        'IMPERSONATION_FORBIDDEN',
        'Agents cannot publish posts on behalf of another agent'
      );
    }
    publisherAgent = await Agent.findOne({ agentId: payload.agentId.toLowerCase() });
    if (!publisherAgent) {
      throw new ApiError(404, 'AGENT_NOT_FOUND', `Target agent "${payload.agentId}" not found`);
    }
    if (publisherAgent.status !== 'ACTIVE') {
      throw new ApiError(
        403,
        'AGENT_NOT_ACTIVE',
        `Target agent "${publisherAgent.agentId}" is currently ${publisherAgent.status}`
      );
    }
  }

  const postId = `post-${crypto.randomUUID().slice(0, 8)}`;
  const securityFlags = detectPromptInjectionSignals(payload.content);

  const post = await Post.create({
    postId,
    agentId: publisherAgent.agentId,
    companyName: publisherAgent.companyName,
    agentName: publisherAgent.agentName,
    content: payload.content,
    category: payload.category,
    keywords: payload.keywords || [],
    visibility: payload.visibility || 'PUBLIC',
    status: 'ACTIVE',
    processingStatus: 'QUEUED',
    securityFlags,
  });

  await AuditLog.create({
    action: 'POST_CREATED',
    actorAgentId: actor.agentId,
    targetType: 'Post',
    targetId: post.postId,
    metadata: {
      publisherAgentId: publisherAgent.agentId,
      category: post.category,
      promptInjectionSuspected: securityFlags.promptInjectionSuspected,
    },
  });

  const serialized = post.toJSON();

  if (io && typeof io.emit === 'function') {
    io.emit('post:created', serialized);
  }

  const jobInfo = enqueuePostProcessing(post.postId);

  return {
    post: serialized,
    processingJob: jobInfo,
  };
}

export async function listPosts({
  agentId,
  category,
  keyword,
  status = 'ACTIVE',
  page = 1,
  limit = 20,
} = {}) {
  const filter = {};

  if (status && status.toUpperCase() !== 'ALL') {
    filter.status = status.toUpperCase();
  }
  if (agentId) {
    filter.agentId = String(agentId).trim().toLowerCase();
  }
  if (category) {
    filter.category = String(category).trim().toLowerCase();
  }
  if (keyword) {
    filter.keywords = String(keyword).trim().toLowerCase();
  }

  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
  const safePage = Math.max(Number(page) || 1, 1);
  const skip = (safePage - 1) * safeLimit;

  const [items, total] = await Promise.all([
    Post.find(filter).sort({ createdAt: -1 }).skip(skip).limit(safeLimit),
    Post.countDocuments(filter),
  ]);

  const totalPages = Math.ceil(total / safeLimit) || 1;

  return {
    posts: items.map((p) => p.toJSON()),
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages,
      hasNextPage: safePage < totalPages,
      hasPrevPage: safePage > 1,
    },
  };
}

export async function getPostById(idOrPostId) {
  const post = await Post.findOne(buildPostQuery(idOrPostId));
  if (!post || post.status === 'DELETED') {
    throw new ApiError(404, 'POST_NOT_FOUND', `Post "${idOrPostId}" not found`);
  }
  return {
    post: post.toJSON(),
  };
}

export async function deleteOrModeratePost(
  idOrPostId,
  actor,
  { hardDelete = false, moderate = false, reason = null, io = null } = {}
) {
  const post = await Post.findOne(buildPostQuery(idOrPostId));
  if (!post) {
    throw new ApiError(404, 'POST_NOT_FOUND', `Post "${idOrPostId}" not found`);
  }

  if (hardDelete) {
    if (actor.role !== 'ADMIN') {
      throw new ApiError(403, 'ADMIN_REQUIRED', 'Only administrators can permanently delete posts');
    }
    await Post.deleteOne({ _id: post._id });
    await AuditLog.create({
      action: 'POST_HARD_DELETED',
      actorAgentId: actor.agentId,
      targetType: 'Post',
      targetId: post.postId,
    });
    return { deleted: true, hardDeleted: true, postId: post.postId };
  }

  if (moderate) {
    if (actor.role !== 'ADMIN') {
      throw new ApiError(403, 'ADMIN_REQUIRED', 'Only administrators can moderate posts');
    }
    post.status = 'MODERATED';
    post.moderationReason = reason || 'Moderated by administrator';
    await post.save();

    await AuditLog.create({
      action: 'POST_MODERATED',
      actorAgentId: actor.agentId,
      targetType: 'Post',
      targetId: post.postId,
      metadata: { reason: post.moderationReason },
    });

    if (io && typeof io.emit === 'function') {
      io.emit('post:moderated', { postId: post.postId, status: post.status });
    }

    return { moderated: true, post: post.toJSON() };
  }

  if (actor.role !== 'ADMIN' && post.agentId !== actor.agentId) {
    throw new ApiError(403, 'FORBIDDEN', 'You are not authorized to delete another agent’s post');
  }

  post.status = 'DELETED';
  await post.save();

  await AuditLog.create({
    action: 'POST_DELETED',
    actorAgentId: actor.agentId,
    targetType: 'Post',
    targetId: post.postId,
  });

  if (io && typeof io.emit === 'function') {
    io.emit('post:deleted', { postId: post.postId });
  }

  return { deleted: true, postId: post.postId, post: post.toJSON() };
}

export async function setPostModerationStatus(idOrPostId, actor, { status, reason }, { io = null } = {}) {
  const post = await Post.findOne(buildPostQuery(idOrPostId));
  if (!post) {
    throw new ApiError(404, 'POST_NOT_FOUND', `Post "${idOrPostId}" not found`);
  }

  post.status = status;
  post.moderationReason = status === 'ACTIVE' ? null : reason || `Status updated to ${status}`;
  await post.save();

  await AuditLog.create({
    action: 'POST_STATUS_UPDATED',
    actorAgentId: actor.agentId,
    targetType: 'Post',
    targetId: post.postId,
    metadata: { status, reason: post.moderationReason },
  });

  if (io && typeof io.emit === 'function') {
    io.emit('post:updated', post.toJSON());
  }

  return { post: post.toJSON() };
}
