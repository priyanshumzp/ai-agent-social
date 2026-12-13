import * as feedbackService from '../services/feedbackService.js';

export async function create(req, res, next) {
  try {
    const feedback = await feedbackService.recordFeedback(req.auth, req.validatedBody);
    res.status(201).json({
      success: true,
      data: { feedback },
    });
  } catch (error) {
    next(error);
  }
}

export async function listByAgent(req, res, next) {
  try {
    const result = await feedbackService.getFeedbackByAgent(req.params.agentId, {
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

export async function overview(_req, res, next) {
  try {
    const result = await feedbackService.getAnalyticsOverview();
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}
