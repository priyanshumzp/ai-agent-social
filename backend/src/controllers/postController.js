import * as postService from '../services/postService.js';

export async function create(req, res, next) {
  try {
    const io = req.app.get('io');
    const result = await postService.createPost(req.auth, req.agent, req.validatedBody, { io });
    res.status(201).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function list(req, res, next) {
  try {
    const result = await postService.listPosts({
      agentId: req.query.agentId,
      category: req.query.category,
      keyword: req.query.keyword,
      status: req.query.status,
      page: req.query.page,
      limit: req.query.limit,
    });
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function getById(req, res, next) {
  try {
    const result = await postService.getPostById(req.params.id);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function remove(req, res, next) {
  try {
    const io = req.app.get('io');
    const result = await postService.deleteOrModeratePost(req.params.id, req.auth, {
      hardDelete: req.query.hard === 'true',
      moderate: req.query.moderate === 'true',
      reason: req.query.reason,
      io,
    });
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function moderate(req, res, next) {
  try {
    const io = req.app.get('io');
    const result = await postService.setPostModerationStatus(
      req.params.id,
      req.auth,
      req.validatedBody,
      { io }
    );
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}
