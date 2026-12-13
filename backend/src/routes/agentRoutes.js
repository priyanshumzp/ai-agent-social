import { Router } from 'express';
import * as agentController from '../controllers/agentController.js';
import { authenticateAgent, requireSelfOrAdmin, validateBody } from '../middleware/auth.js';
import {
  authenticateAgentSchema,
  registerAgentSchema,
  updateAgentSchema,
} from '../utils/validators.js';

const router = Router();

router.post('/register', validateBody(registerAgentSchema), agentController.register);
router.post('/authenticate', validateBody(authenticateAgentSchema), agentController.authenticate);
router.get('/', agentController.list);
router.get('/:id', agentController.getById);
router.patch(
  '/:id',
  authenticateAgent,
  requireSelfOrAdmin('id'),
  validateBody(updateAgentSchema),
  agentController.update
);
router.delete('/:id', authenticateAgent, requireSelfOrAdmin('id'), agentController.remove);

export default router;
