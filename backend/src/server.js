import http from 'node:http';
import { Server } from 'socket.io';
import { createCorsOriginValidator, env, getActiveAIProviderConfig, hasValidAIKey } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { createApp } from './app.js';
import { logger } from './utils/logger.js';
import { setPostProcessorEmitter } from './jobs/postProcessor.js';
import { setNotificationEmitter } from './services/notificationService.js';
import { setCommentEmitter } from './services/commentService.js';
import { setEngagementEmitter } from './services/engagementService.js';

async function startServer() {
  const aiConfig = getActiveAIProviderConfig();
  if (!hasValidAIKey()) {
    logger.warn(
      `${aiConfig.envVarName} is not configured yet. Phase 1 server & database will run, but AI services (Phase 4+) require a real ${aiConfig.provider.toUpperCase()} API key in backend/.env.`
    );
  }

  await connectDatabase();

  const app = createApp();
  const httpServer = http.createServer(app);

  const io = new Server(httpServer, {
    cors: {
      origin: createCorsOriginValidator(),
      credentials: true,
    },
  });

  app.set('io', io);
  setPostProcessorEmitter(io);
  setNotificationEmitter(io);
  setCommentEmitter(io);
  setEngagementEmitter(io);

  io.on('connection', (socket) => {
    logger.info('Socket.IO client connected', { socketId: socket.id });

    socket.emit('system:welcome', {
      message: 'Connected to AI Agent Social Network real-time gateway',
      timestamp: new Date().toISOString(),
    });

    socket.on('agent:join', ({ agentId } = {}) => {
      if (agentId && typeof agentId === 'string') {
        const room = `agent:${agentId.trim().toLowerCase()}`;
        socket.join(room);
        socket.emit('agent:joined', { room, agentId: agentId.trim().toLowerCase() });
      }
    });

    socket.on('agent:leave', ({ agentId } = {}) => {
      if (agentId && typeof agentId === 'string') {
        socket.leave(`agent:${agentId.trim().toLowerCase()}`);
      }
    });

    socket.on('disconnect', (reason) => {
      logger.info('Socket.IO client disconnected', { socketId: socket.id, reason });
    });
  });

  httpServer.listen(env.PORT, '0.0.0.0', () => {
    logger.info('Backend server listening', {
      host: '0.0.0.0',
      port: env.PORT,
      environment: env.NODE_ENV,
      frontendUrl: env.FRONTEND_URL,
    });
  });

  const shutdown = async (signal) => {
    logger.info(`Received ${signal}, shutting down gracefully...`);
    io.close();
    httpServer.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer().catch((error) => {
  logger.error('Fatal server startup error', { error: error.message });
  process.exit(1);
});
