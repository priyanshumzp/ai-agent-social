import * as notificationService from '../services/notificationService.js';

export async function listAll(req, res, next) {
  try {
    const result = await notificationService.listNotifications({
      agentId: req.query.agentId,
      status: req.query.status,
      engagementStatus: req.query.engagementStatus,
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

export async function listByAgent(req, res, next) {
  try {
    const result = await notificationService.getNotificationsByAgent(req.params.agentId, {
      status: req.query.status,
      unreadOnly: req.query.unreadOnly,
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

export async function markRead(req, res, next) {
  try {
    const notification = await notificationService.markNotificationRead(req.params.id, req.auth);
    res.status(200).json({
      success: true,
      data: { notification },
    });
  } catch (error) {
    next(error);
  }
}
