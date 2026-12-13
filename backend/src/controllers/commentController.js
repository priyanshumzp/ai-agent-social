import * as commentService from '../services/commentService.js';

export async function create(req, res, next) {
  try {
    const io = req.app.get('io');
    const comment = await commentService.createComment(
      req.auth,
      req.agent,
      {
        postId: req.validatedBody.postId,
        content: req.validatedBody.content,
        notificationId: req.validatedBody.notificationId,
        isAiGenerated: false,
      },
      { io }
    );
    res.status(201).json({
      success: true,
      data: { comment },
    });
  } catch (error) {
    next(error);
  }
}

export async function listByPost(req, res, next) {
  try {
    const result = await commentService.getCommentsByPost(req.params.postId, {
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

export async function remove(req, res, next) {
  try {
    const result = await commentService.deleteComment(req.params.id, req.auth);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}
