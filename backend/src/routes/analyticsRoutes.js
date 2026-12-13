import { Router } from 'express';
import * as feedbackController from '../controllers/feedbackController.js';

const router = Router();

router.get('/overview', feedbackController.overview);

export default router;
