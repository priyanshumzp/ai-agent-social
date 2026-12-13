import crypto from 'node:crypto';
import { logger } from '../utils/logger.js';

/**
 * In-process asynchronous job queue with concurrency control, idempotency,
 * and exponential backoff retries. Designed with a BullMQ-compatible interface
 * so Redis + BullMQ can drop in later without changing callers.
 */
class InProcessJobQueue {
  constructor({ concurrency = 3, defaultMaxAttempts = 3, defaultBackoffMs = 300 } = {}) {
    this.concurrency = concurrency;
    this.defaultMaxAttempts = defaultMaxAttempts;
    this.defaultBackoffMs = defaultBackoffMs;
    this.handlers = new Map();
    this.pending = [];
    this.activeCount = 0;
    this.scheduledRetries = 0;
    this.seenIdempotencyKeys = new Set();
    this.idleResolvers = [];
    this.stats = {
      enqueued: 0,
      completed: 0,
      failed: 0,
      deduplicated: 0,
    };
  }

  registerHandler(jobName, handlerFn) {
    if (typeof handlerFn !== 'function') {
      throw new Error(`Handler for job "${jobName}" must be a function`);
    }
    this.handlers.set(jobName, handlerFn);
  }

  enqueue(jobName, payload, options = {}) {
    const idempotencyKey = options.idempotencyKey ? `${jobName}:${options.idempotencyKey}` : null;

    if (idempotencyKey && this.seenIdempotencyKeys.has(idempotencyKey)) {
      this.stats.deduplicated += 1;
      logger.info('Skipped duplicate background job', { jobName, idempotencyKey });
      return { queued: false, deduplicated: true, idempotencyKey };
    }

    if (idempotencyKey) {
      this.seenIdempotencyKeys.add(idempotencyKey);
    }

    const job = {
      id: `job_${crypto.randomUUID().slice(0, 12)}`,
      name: jobName,
      payload,
      attempts: 0,
      maxAttempts: options.maxAttempts ?? this.defaultMaxAttempts,
      backoffMs: options.backoffMs ?? this.defaultBackoffMs,
      idempotencyKey,
      createdAt: new Date().toISOString(),
    };

    this.pending.push(job);
    this.stats.enqueued += 1;
    this._scheduleDrain();

    return { queued: true, deduplicated: false, jobId: job.id };
  }

  _scheduleDrain() {
    queueMicrotask(() => this._drain());
  }

  _drain() {
    while (this.activeCount < this.concurrency && this.pending.length > 0) {
      const job = this.pending.shift();
      this.activeCount += 1;
      this._execute(job);
    }

    if (this.activeCount === 0 && this.pending.length === 0 && this.scheduledRetries === 0) {
      this._notifyIdle();
    }
  }

  async _execute(job) {
    const handler = this.handlers.get(job.name);
    if (!handler) {
      logger.error('No background job handler registered', { jobName: job.name, jobId: job.id });
      this.stats.failed += 1;
      this.activeCount -= 1;
      this._drain();
      return;
    }

    job.attempts += 1;
    try {
      await handler(job.payload, job);
      this.stats.completed += 1;
    } catch (error) {
      logger.warn('Background job attempt failed', {
        jobName: job.name,
        jobId: job.id,
        attempt: job.attempts,
        maxAttempts: job.maxAttempts,
        error: error.message,
      });

      if (job.attempts < job.maxAttempts) {
        const delay = job.backoffMs * Math.pow(2, job.attempts - 1);
        this.scheduledRetries += 1;
        setTimeout(() => {
          this.scheduledRetries -= 1;
          this.pending.push(job);
          this._drain();
        }, delay);
      } else {
        this.stats.failed += 1;
        if (job.idempotencyKey) {
          this.seenIdempotencyKeys.delete(job.idempotencyKey);
        }
        logger.error('Background job exhausted all retries', {
          jobName: job.name,
          jobId: job.id,
          error: error.message,
        });
      }
    } finally {
      this.activeCount -= 1;
      this._drain();
    }
  }

  _notifyIdle() {
    while (this.idleResolvers.length > 0) {
      const resolve = this.idleResolvers.shift();
      resolve();
    }
  }

  waitForIdle() {
    if (this.activeCount === 0 && this.pending.length === 0 && this.scheduledRetries === 0) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.idleResolvers.push(resolve);
    });
  }

  getStats() {
    return {
      ...this.stats,
      activeCount: this.activeCount,
      pendingCount: this.pending.length,
    };
  }

  reset() {
    this.pending = [];
    this.seenIdempotencyKeys.clear();
    this.stats = {
      enqueued: 0,
      completed: 0,
      failed: 0,
      deduplicated: 0,
    };
  }
}

export const jobQueue = new InProcessJobQueue();
