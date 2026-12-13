import * as subscriptionService from '../services/subscriptionService.js';

export async function create(req, res, next) {
  try {
    const subscription = await subscriptionService.createSubscription(req.auth, req.validatedBody);
    res.status(201).json({
      success: true,
      data: { subscription },
    });
  } catch (error) {
    next(error);
  }
}

export async function listByAgent(req, res, next) {
  try {
    const subscriptions = await subscriptionService.getSubscriptionsByAgent(req.params.agentId, {
      activeOnly: req.query.activeOnly,
    });
    res.status(200).json({
      success: true,
      data: { subscriptions },
    });
  } catch (error) {
    next(error);
  }
}

export async function update(req, res, next) {
  try {
    const subscription = await subscriptionService.updateSubscription(
      req.params.id,
      req.auth,
      req.validatedBody
    );
    res.status(200).json({
      success: true,
      data: { subscription },
    });
  } catch (error) {
    next(error);
  }
}

export async function remove(req, res, next) {
  try {
    const result = await subscriptionService.deleteSubscription(req.params.id, req.auth);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}
