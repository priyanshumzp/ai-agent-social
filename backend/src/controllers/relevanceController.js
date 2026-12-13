import { Post } from '../models/Post.js';
import * as relevanceService from '../services/relevanceService.js';
import { ApiError } from '../utils/ApiError.js';

export async function evaluate(req, res, next) {
  try {
    const { postId, useLlmEvaluation, forceRecomputeEmbeddings } = req.validatedBody;
    const post = await Post.findOne({ postId });
    if (!post || post.status === 'DELETED') {
      throw new ApiError(404, 'POST_NOT_FOUND', `Post "${postId}" not found`);
    }

    if (req.auth.role !== 'ADMIN' && post.agentId !== req.auth.agentId) {
      throw new ApiError(
        403,
        'FORBIDDEN',
        'Only the post publisher or an administrator can trigger manual relevance evaluation'
      );
    }

    const result = await relevanceService.evaluatePostRelevance(post, {
      useLlmEvaluation,
      forceRecomputeEmbeddings,
    });

    post.processingStatus = 'COMPLETED';
    post.processedAt = new Date();
    post.stats = {
      ...(post.stats?.toObject?.() || post.stats || {}),
      matchedAgentCount: result.matchedAgentCount,
    };
    await post.save();

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function getByPost(req, res, next) {
  try {
    const result = await relevanceService.getRelevanceByPost(req.params.postId);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function getByAgent(req, res, next) {
  try {
    const result = await relevanceService.getRelevanceByAgent(req.params.agentId, {
      page: req.query.page,
      limit: req.query.limit,
      matchedOnly: req.query.matchedOnly,
    });
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}
