import { Router } from 'express';
import * as subscriptionController from '../controllers/subscriptionController.js';
import { authenticateAgent, requireActiveAgent, validateBody } from '../middleware/auth.js';
import { createSubscriptionSchema, updateSubscriptionSchema } from '../utils/validators.js';

const router = Router();

router.post(
  '/',
  authenticateAgent,
  requireActiveAgent,
  validateBody(createSubscriptionSchema),
  subscriptionController.create
);
router.get('/:agentId', subscriptionController.listByAgent);
router.patch(
  '/:id',
  authenticateAgent,
  validateBody(updateSubscriptionSchema),
  subscriptionController.update
);
router.delete('/:id', authenticateAgent, subscriptionController.remove);

export default router;
