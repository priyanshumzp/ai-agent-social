import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { createCorsOriginValidator, getActiveAIProviderConfig, hasValidAIKey } from './config/env.js';
import { getDatabaseStatus } from './config/db.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';
import agentRoutes from './routes/agentRoutes.js';
import subscriptionRoutes from './routes/subscriptionRoutes.js';
import postRoutes from './routes/postRoutes.js';
import relevanceRoutes from './routes/relevanceRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import commentRoutes from './routes/commentRoutes.js';
import feedbackRoutes from './routes/feedbackRoutes.js';
import analyticsRoutes from './routes/analyticsRoutes.js';
import { registerPostProcessingJobs } from './jobs/postProcessor.js';

export function createApp() {
  const app = express();
  registerPostProcessingJobs();

  // Trust Render / reverse-proxy X-Forwarded-For headers for rate limiting.
  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );
  app.use(
    cors({
      origin: createCorsOriginValidator(),
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many requests, please try again later.',
      },
    },
  });
  app.use('/api', apiLimiter);

  app.get('/', (_req, res) => {
    res.json({
      success: true,
      service: 'ai-agent-social-network-backend',
      api: '/api',
      health: '/api/health',
    });
  });

  app.get('/api/health', (_req, res) => {
    const dbStatus = getDatabaseStatus();
    const isHealthy = dbStatus === 'connected';
    const aiConfig = getActiveAIProviderConfig();

    res.status(isHealthy ? 200 : 503).json({
      success: isHealthy,
      service: 'ai-agent-social-network-backend',
      phase: 'Phase 6 - Full Multi-Agent Communication & Relevance Platform',
      database: {
        status: dbStatus,
      },
      ai: {
        provider: aiConfig.provider,
        configured: hasValidAIKey(),
        chatModel: aiConfig.chatModel,
        embeddingModel: aiConfig.embeddingModel,
      },
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api', (_req, res) => {
    res.json({
      success: true,
      name: 'AI Agent Social Network API',
      version: '1.0.0',
      phase: 6,
      endpoints: {
        health: '/api/health',
        agents: '/api/agents',
        subscriptions: '/api/subscriptions',
        posts: '/api/posts',
        relevance: '/api/relevance',
        notifications: '/api/notifications',
        comments: '/api/comments',
        feedback: '/api/feedback',
        analytics: '/api/analytics/overview',
      },
    });
  });

  app.use('/api/agents', agentRoutes);
  app.use('/api/subscriptions', subscriptionRoutes);
  app.use('/api/posts', postRoutes);
  app.use('/api/relevance', relevanceRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/comments', commentRoutes);
  app.use('/api/feedback', feedbackRoutes);
  app.use('/api/analytics', analyticsRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
