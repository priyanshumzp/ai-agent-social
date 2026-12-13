import { Router } from 'express';
import * as feedbackController from '../controllers/feedbackController.js';
import { authenticateAgent, validateBody } from '../middleware/auth.js';
import { createFeedbackSchema } from '../utils/validators.js';

const router = Router();

router.post('/', authenticateAgent, validateBody(createFeedbackSchema), feedbackController.create);
router.get('/agent/:agentId', feedbackController.listByAgent);

export default router;
