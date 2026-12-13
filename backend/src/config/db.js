import mongoose from 'mongoose';
import { env } from './env.js';
import { logger } from '../utils/logger.js';

const READY_STATE_MAP = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

export function getDatabaseStatus() {
  return READY_STATE_MAP[mongoose.connection.readyState] || 'unknown';
}

export async function connectDatabase(uri = env.MONGODB_URI) {
  const isLocalMongoUri = /^mongodb:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/i.test(uri);
  if ((env.NODE_ENV === 'production' || process.env.RENDER === 'true') && isLocalMongoUri) {
    logger.warn(
      'MONGODB_URI points to localhost/127.0.0.1 in a hosted environment. Set MONGODB_URI in Render Environment Variables to a MongoDB Atlas URI (mongodb+srv://...).'
    );
  }

  try {
    mongoose.set('strictQuery', true);

    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 15000,
    });

    logger.info('Connected to MongoDB', {
      host: mongoose.connection.host,
      database: mongoose.connection.name,
    });

    mongoose.connection.on('error', (err) => {
      logger.error('MongoDB runtime error', { error: err.message });
    });

    mongoose.connection.on('disconnected', () => {
      logger.warn('MongoDB disconnected');
    });

    return mongoose.connection;
  } catch (error) {
    logger.error('Failed to connect to MongoDB', {
      error: error.message,
      hint: 'Ensure local mongod is running or MONGODB_URI points to a reachable MongoDB Atlas cluster.',
    });
    throw error;
  }
}

export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    logger.info('Disconnected from MongoDB');
  }
}
