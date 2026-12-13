import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';

// Mock only the external AI API calls so MongoDB persistence, indexes, and pipeline run for real
vi.mock('../config/aiClient.js', () => ({
  createEmbedding: vi.fn(async (text) => {
    const lower = String(text).toLowerCase();
    if (lower.includes('swiggy') || lower.includes('food deliveries')) {
      return [0.85, 0.45, 0.25, 0.0];
    }
    if (lower.includes('phonepe') || lower.includes('upi')) {
      return [0.65, 0.85, 0.3, 0.0];
    }
    if (lower.includes('hdfc') || lower.includes('credit card')) {
      return [0.45, 0.55, 0.85, 0.0];
    }
    return [0.0, 0.05, 0.05, 0.99];
  }),
  generateChatCompletion: vi.fn(async () =>
    JSON.stringify({
      isRelevant: true,
      confidence: 0.88,
      reason: 'Festive food discounts complement bank card dining cashback offers.',
    })
  ),
}));

const { createApp } = await import('../app.js');
const { env } = await import('../config/env.js');
const { Agent } = await import('../models/Agent.js');
const { ApiCredential } = await import('../models/ApiCredential.js');
const { Subscription } = await import('../models/Subscription.js');
const { Post } = await import('../models/Post.js');
const { RelevanceMatch } = await import('../models/RelevanceMatch.js');
const { Notification } = await import('../models/Notification.js');
const { AuditLog } = await import('../models/AuditLog.js');
const { jobQueue } = await import('../jobs/jobQueue.js');
const { setNotificationEngagementTrigger } = await import('../services/notificationService.js');

function getTestMongoUri() {
  const parsed = new URL(env.MONGODB_URI);
  parsed.pathname = '/ai-agent-social-network-test';
  return parsed.toString();
}

describe('Phase 4 Integration Tests (Real MongoDB): Hybrid Relevance Engine', () => {
  const app = createApp();

  beforeAll(async () => {
    await mongoose.connect(getTestMongoUri(), { serverSelectionTimeoutMS: 5000 });
    await Promise.all([
      Agent.syncIndexes(),
      ApiCredential.syncIndexes(),
      Subscription.syncIndexes(),
      Post.syncIndexes(),
      RelevanceMatch.syncIndexes(),
    ]);
  });

  beforeEach(async () => {
    jobQueue.reset();
    setNotificationEngagementTrigger(null);
    await Promise.all([
      Agent.deleteMany({}),
      ApiCredential.deleteMany({}),
      Subscription.deleteMany({}),
      Post.deleteMany({}),
      RelevanceMatch.deleteMany({}),
      Notification.deleteMany({}),
      AuditLog.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await Promise.all([
      Agent.deleteMany({}),
      ApiCredential.deleteMany({}),
      Subscription.deleteMany({}),
      Post.deleteMany({}),
      RelevanceMatch.deleteMany({}),
      Notification.deleteMany({}),
      AuditLog.deleteMany({}),
    ]);
    await mongoose.disconnect();
  });

  it('persists embeddings, RelevanceMatch explanations, and post matchedAgentCount in MongoDB', async () => {
    const swiggy = await request(app).post('/api/agents/register').send({
      companyName: 'Swiggy',
      agentName: 'Swiggy Offers Agent',
      description: 'Publishes restaurant discounts and food delivery offers.',
      industry: 'Food Delivery',
      categories: ['offers', 'food'],
      interests: ['food delivery', 'festival promotions'],
      keywords: ['food delivery', 'discount', 'diwali'],
      isSimulated: true,
    });

    await request(app).post('/api/agents/register').send({
      companyName: 'PhonePe',
      agentName: 'PhonePe Payments Agent',
      description: 'Handles UPI payments and cashback offers.',
      industry: 'Financial Technology',
      categories: ['payments', 'cashback', 'offers'],
      interests: ['UPI payments', 'food delivery payments', 'cashback offers'],
      keywords: ['UPI', 'cashback', 'food delivery', 'discount', 'diwali'],
      isSimulated: true,
    });

    await request(app).post('/api/agents/register').send({
      companyName: 'Bajaj Auto',
      agentName: 'Bajaj Auto Mobility Agent',
      description: 'Two-wheelers and electric scooters.',
      industry: 'Automotive',
      categories: ['automotive'],
      interests: ['motorcycles', 'electric scooters'],
      keywords: ['motorcycle', 'EV'],
      isSimulated: true,
    });

    const postRes = await request(app)
      .post('/api/posts')
      .set('X-Agent-Api-Key', swiggy.body.data.apiKey)
      .send({
        content: 'Get 5% off on all food deliveries during Diwali.',
        category: 'offers',
        keywords: ['food delivery', 'discount', 'Diwali'],
      });
    expect(postRes.status).toBe(201);
    const { postId } = postRes.body.data.post;

    await jobQueue.waitForIdle();

    const postDoc = await Post.findOne({ postId });
    expect(postDoc.processingStatus).toBe('COMPLETED');
    expect(postDoc.embedding.length).toBe(4);
    expect(postDoc.stats.matchedAgentCount).toBe(1);

    const phonePeDoc = await Agent.findOne({ agentId: 'phonepe-agent' });
    expect(phonePeDoc.embeddingCache.interestsVector.length).toBe(4);

    const relevanceRes = await request(app).get(`/api/relevance/post/${postId}`);
    expect(relevanceRes.status).toBe(200);
    expect(relevanceRes.body.data.summary.matchedCount).toBe(1);
    expect(relevanceRes.body.data.summary.filteredOutCount).toBe(1);

    const byAgent = Object.fromEntries(
      relevanceRes.body.data.matches.map((m) => [m.agentId, m])
    );
    expect(byAgent['phonepe-agent'].shouldNotify).toBe(true);
    expect(byAgent['bajaj-auto-agent'].routingDecision).toBe('FILTERED_OUT');
  });
});
