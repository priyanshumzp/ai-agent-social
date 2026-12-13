import { Router } from 'express';
import * as commentController from '../controllers/commentController.js';
import { authenticateAgent, requireActiveAgent, validateBody } from '../middleware/auth.js';
import { createCommentSchema } from '../utils/validators.js';

const router = Router();

router.post(
  '/',
  authenticateAgent,
  requireActiveAgent,
  validateBody(createCommentSchema),
  commentController.create
);
router.get('/post/:postId', commentController.listByPost);
router.delete('/:id', authenticateAgent, commentController.remove);

export default router;
