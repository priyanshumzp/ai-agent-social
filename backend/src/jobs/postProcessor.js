import { Post } from '../models/Post.js';
import { logger } from '../utils/logger.js';
import { jobQueue } from './jobQueue.js';
import { evaluatePostRelevance } from '../services/relevanceService.js';
import {
  createAndDeliverNotificationsForPost,
  registerNotificationJobs,
  setNotificationEngagementTrigger,
} from '../services/notificationService.js';
import {
  enqueueEngagementEvaluation,
  registerEngagementJobs,
} from '../services/engagementService.js';
import { getFeedbackAdjustment } from '../services/feedbackService.js';

export const PROCESS_POST_JOB = 'post:process';

let socketEmitter = null;
let pipelineHook = async (post) => {
  const relevanceResult = await evaluatePostRelevance(post, {
    feedbackAdjustmentProvider: getFeedbackAdjustment,
  });
  const notifResult = await createAndDeliverNotificationsForPost(
    post,
    relevanceResult.matches
  );
  return {
    matchedAgentCount: relevanceResult.matchedAgentCount,
    notifiedAgentCount: notifResult.deliveredCount,
  };
};

/**
 * Attaches a Socket.IO server instance (or emitter) so background jobs can broadcast live updates.
 */
export function setPostProcessorEmitter(io) {
  socketEmitter = io;
}

/**
 * Registers the downstream relevance + notification + engagement pipeline (Phase 4-6).
 */
export function setPostProcessingPipeline(fn) {
  pipelineHook = fn;
}

function emitEvent(eventName, payload) {
  if (socketEmitter && typeof socketEmitter.emit === 'function') {
    socketEmitter.emit(eventName, payload);
  }
}

export async function handleProcessPostJob({ postId }) {
  const post = await Post.findOne({ postId });
  if (!post) {
    logger.warn('Skipping background post processing: post not found', { postId });
    return { skipped: true, reason: 'POST_NOT_FOUND' };
  }

  if (post.status !== 'ACTIVE') {
    logger.info('Skipping background post processing: post is not active', {
      postId,
      status: post.status,
    });
    return { skipped: true, reason: `POST_${post.status}` };
  }

  post.processingStatus = 'PROCESSING';
  post.processingError = null;
  await post.save();

  emitEvent('post:processing', {
    postId: post.postId,
    processingStatus: post.processingStatus,
    timestamp: new Date().toISOString(),
  });

  try {
    let pipelineResult = { matchedAgentCount: 0, notifiedAgentCount: 0 };

    if (typeof pipelineHook === 'function') {
      pipelineResult = (await pipelineHook(post)) || pipelineResult;
    }

    post.processingStatus = 'COMPLETED';
    post.processedAt = new Date();
    post.stats = {
      ...(post.stats?.toObject?.() || post.stats || {}),
      matchedAgentCount: pipelineResult.matchedAgentCount ?? post.stats?.matchedAgentCount ?? 0,
      notifiedAgentCount: pipelineResult.notifiedAgentCount ?? post.stats?.notifiedAgentCount ?? 0,
    };
    await post.save();

    emitEvent('post:processed', {
      postId: post.postId,
      processingStatus: post.processingStatus,
      stats: post.stats,
      processedAt: post.processedAt,
    });

    logger.info('Post background processing completed', {
      postId: post.postId,
      matchedAgentCount: post.stats.matchedAgentCount,
    });

    return { completed: true, postId: post.postId };
  } catch (error) {
    post.processingStatus = 'FAILED';
    post.processingError = error.message;
    await post.save();

    emitEvent('post:processing_failed', {
      postId: post.postId,
      processingStatus: 'FAILED',
      error: error.message,
    });

    throw error;
  }
}

export function registerPostProcessingJobs() {
  jobQueue.registerHandler(PROCESS_POST_JOB, handleProcessPostJob);
  registerNotificationJobs();
  registerEngagementJobs();
  setNotificationEngagementTrigger(enqueueEngagementEvaluation);
}

export function enqueuePostProcessing(postId) {
  return jobQueue.enqueue(
    PROCESS_POST_JOB,
    { postId },
    {
      idempotencyKey: postId,
      maxAttempts: 3,
      backoffMs: 250,
    }
  );
}
