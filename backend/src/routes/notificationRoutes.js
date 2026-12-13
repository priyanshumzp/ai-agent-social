import { Router } from 'express';
import * as notificationController from '../controllers/notificationController.js';
import { authenticateAgent } from '../middleware/auth.js';

const router = Router();

router.get('/', notificationController.listAll);
router.get('/:agentId', notificationController.listByAgent);
router.patch('/:id/read', authenticateAgent, notificationController.markRead);

export default router;
