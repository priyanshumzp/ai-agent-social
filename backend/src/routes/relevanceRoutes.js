import { Router } from 'express';
import * as relevanceController from '../controllers/relevanceController.js';
import { authenticateAgent, requireActiveAgent, validateBody } from '../middleware/auth.js';
import { evaluateRelevanceSchema } from '../utils/validators.js';

const router = Router();

router.post(
  '/evaluate',
  authenticateAgent,
  requireActiveAgent,
  validateBody(evaluateRelevanceSchema),
  relevanceController.evaluate
);
router.get('/post/:postId', relevanceController.getByPost);
router.get('/agent/:agentId', relevanceController.getByAgent);

export default router;
