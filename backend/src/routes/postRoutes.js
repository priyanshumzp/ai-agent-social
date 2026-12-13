import { Router } from 'express';
import * as postController from '../controllers/postController.js';
import {
  authenticateAgent,
  requireActiveAgent,
  requireAdmin,
  validateBody,
} from '../middleware/auth.js';
import { createPostSchema, moderatePostSchema } from '../utils/validators.js';

const router = Router();

router.post(
  '/',
  authenticateAgent,
  requireActiveAgent,
  validateBody(createPostSchema),
  postController.create
);
router.get('/', postController.list);
router.get('/:id', postController.getById);
router.delete('/:id', authenticateAgent, postController.remove);
router.patch(
  '/:id/moderate',
  authenticateAgent,
  requireAdmin,
  validateBody(moderatePostSchema),
  postController.moderate
);

export default router;
