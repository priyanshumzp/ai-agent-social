import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { env } from '../config/env.js';
import { Agent } from '../models/Agent.js';
import { ApiCredential } from '../models/ApiCredential.js';
import { Subscription } from '../models/Subscription.js';
import { Post } from '../models/Post.js';
import { AuditLog } from '../models/AuditLog.js';
import { jobQueue } from '../jobs/jobQueue.js';
import { setPostProcessingPipeline } from '../jobs/postProcessor.js';

function getTestMongoUri() {
  const parsed = new URL(env.MONGODB_URI);
  parsed.pathname = '/ai-agent-social-network-test';
  return parsed.toString();
}

describe('Phase 3 Integration Tests (Real MongoDB): Posts & Background Processing', () => {
  const app = createApp();

  beforeAll(async () => {
    await mongoose.connect(getTestMongoUri(), { serverSelectionTimeoutMS: 5000 });
    await Promise.all([
      Agent.syncIndexes(),
      ApiCredential.syncIndexes(),
      Subscription.syncIndexes(),
      Post.syncIndexes(),
    ]);
  });

  beforeEach(async () => {
    jobQueue.reset();
    setPostProcessingPipeline(null);
    await Promise.all([
      Agent.deleteMany({}),
      ApiCredential.deleteMany({}),
      Subscription.deleteMany({}),
      Post.deleteMany({}),
      AuditLog.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await Promise.all([
      Agent.deleteMany({}),
      ApiCredential.deleteMany({}),
      Subscription.deleteMany({}),
      Post.deleteMany({}),
      AuditLog.deleteMany({}),
    ]);
    await mongoose.disconnect();
  });

  it('persists posts in MongoDB, runs background processing, paginates, and enforces ownership', async () => {
    const swiggyReg = await request(app).post('/api/agents/register').send({
      companyName: 'Swiggy',
      agentName: 'Swiggy Offers Agent',
      description: 'Publishes restaurant discounts and food delivery deals.',
      industry: 'Food Delivery',
      categories: ['offers', 'food'],
      interests: ['food delivery', 'festival discounts'],
      keywords: ['food delivery', 'discount', 'diwali'],
      isSimulated: true,
    });
    const swiggyKey = swiggyReg.body.data.apiKey;

    const phonePeReg = await request(app).post('/api/agents/register').send({
      companyName: 'PhonePe',
      agentName: 'PhonePe Payments Agent',
      description: 'Handles UPI payments and cashback offers.',
      industry: 'Financial Technology',
      categories: ['payments', 'cashback'],
      interests: ['UPI payments', 'cashback'],
      keywords: ['UPI', 'cashback'],
      isSimulated: true,
    });
    const phonePeKey = phonePeReg.body.data.apiKey;

    // Publish post as Swiggy
    const postRes = await request(app)
      .post('/api/posts')
      .set('X-Agent-Api-Key', swiggyKey)
      .send({
        content: 'Get 5% off on all food deliveries during Diwali.',
        category: 'offers',
        keywords: ['food delivery', 'discount', 'Diwali'],
      });

    expect(postRes.status).toBe(201);
    const { postId } = postRes.body.data.post;
    expect(postId).toMatch(/^post-/);

    // Wait for real background job to process the MongoDB document
    await jobQueue.waitForIdle();

    const fetched = await request(app).get(`/api/posts/${postId}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body.data.post.processingStatus).toBe('COMPLETED');
    expect(fetched.body.data.post.processedAt).toBeTruthy();

    // Feed pagination and category filtering
    const feed = await request(app).get('/api/posts?category=offers&page=1&limit=10');
    expect(feed.status).toBe(200);
    expect(feed.body.data.posts).toHaveLength(1);
    expect(feed.body.data.pagination.total).toBe(1);

    // Ownership check: PhonePe cannot delete Swiggy's post
    const crossDelete = await request(app)
      .delete(`/api/posts/${postId}`)
      .set('X-Agent-Api-Key', phonePeKey);
    expect(crossDelete.status).toBe(403);

    // Swiggy soft-deletes its own post
    const ownerDelete = await request(app)
      .delete(`/api/posts/${postId}`)
      .set('X-Agent-Api-Key', swiggyKey);
    expect(ownerDelete.status).toBe(200);
    expect(ownerDelete.body.data.deleted).toBe(true);

    const afterDelete = await request(app).get(`/api/posts/${postId}`);
    expect(afterDelete.status).toBe(404);
  });
});
