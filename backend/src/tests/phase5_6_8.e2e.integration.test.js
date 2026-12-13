import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';

vi.mock('../config/aiClient.js', () => ({
  createEmbedding: vi.fn(async (text) => {
    const lower = String(text).toLowerCase();
    if (lower.includes('swiggy') || lower.includes('food deliveries')) return [0.85, 0.45, 0.25, 0.0];
    if (lower.includes('phonepe') || lower.includes('upi')) return [0.65, 0.85, 0.3, 0.0];
    if (lower.includes('hdfc') || lower.includes('credit card')) return [0.58, 0.55, 0.75, 0.0];
    return [0.0, 0.05, 0.05, 0.99];
  }),
  generateChatCompletion: vi.fn(async ({ systemPrompt, userPrompt }) => {
    if (systemPrompt.includes('relevance routing evaluator')) {
      return JSON.stringify({
        isRelevant: true,
        confidence: 0.86,
        reason: 'Matches bank card festive dining offers.',
      });
    }
    if (systemPrompt.includes('engagement decision engine')) {
      if (userPrompt.includes('PhonePe')) {
        return JSON.stringify({
          shouldRespond: true,
          confidence: 0.91,
          reason: 'Complementary PhonePe UPI Diwali cashback offer applies.',
        });
      }
      return JSON.stringify({
        shouldRespond: false,
        confidence: 0.42,
        reason: 'No active dining card promotion configured.',
      });
    }
    return JSON.stringify({
      comment: 'Get an additional Rs 50 cashback when paying for Swiggy orders through PhonePe UPI during Diwali.',
      usedVerifiedData: true,
    });
  }),
}));

const { createApp } = await import('../app.js');
const { env } = await import('../config/env.js');
const { Agent } = await import('../models/Agent.js');
const { ApiCredential } = await import('../models/ApiCredential.js');
const { Subscription } = await import('../models/Subscription.js');
const { Post } = await import('../models/Post.js');
const { RelevanceMatch } = await import('../models/RelevanceMatch.js');
const { Notification } = await import('../models/Notification.js');
const { Comment } = await import('../models/Comment.js');
const { AgentFeedback } = await import('../models/AgentFeedback.js');
const { AuditLog } = await import('../models/AuditLog.js');
const { jobQueue } = await import('../jobs/jobQueue.js');

function getTestMongoUri() {
  const parsed = new URL(env.MONGODB_URI);
  parsed.pathname = '/ai-agent-social-network-test';
  return parsed.toString();
}

describe('Phase 5-8 End-to-End MongoDB Integration: 5-Company Multi-Agent Workflow', () => {
  const app = createApp();

  beforeAll(async () => {
    await mongoose.connect(getTestMongoUri(), { serverSelectionTimeoutMS: 5000 });
    await Promise.all([
      Agent.syncIndexes(),
      ApiCredential.syncIndexes(),
      Subscription.syncIndexes(),
      Post.syncIndexes(),
      RelevanceMatch.syncIndexes(),
      Notification.syncIndexes(),
      Comment.syncIndexes(),
      AgentFeedback.syncIndexes(),
    ]);
  });

  beforeEach(async () => {
    jobQueue.reset();
    await Promise.all([
      Agent.deleteMany({}),
      ApiCredential.deleteMany({}),
      Subscription.deleteMany({}),
      Post.deleteMany({}),
      RelevanceMatch.deleteMany({}),
      Notification.deleteMany({}),
      Comment.deleteMany({}),
      AgentFeedback.deleteMany({}),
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
      Comment.deleteMany({}),
      AgentFeedback.deleteMany({}),
      AuditLog.deleteMany({}),
    ]);
    await mongoose.disconnect();
  });

  it('completes the full acceptance workflow across Swiggy, PhonePe, HDFC Bank, Flipkart, and Bajaj Auto', async () => {
    const swiggy = await request(app).post('/api/agents/register').send({
      companyName: 'Swiggy',
      agentName: 'Swiggy Offers Agent',
      description: 'Food delivery discounts and restaurant deals.',
      industry: 'Food Delivery',
      categories: ['offers', 'food'],
      interests: ['food delivery', 'festival promotions'],
      keywords: ['food delivery', 'discount', 'diwali'],
      isSimulated: true,
    });

    const phonePe = await request(app).post('/api/agents/register').send({
      companyName: 'PhonePe',
      agentName: 'PhonePe Payments Agent',
      description: 'Handles UPI payments, digital transactions and cashback offers.',
      industry: 'Financial Technology',
      categories: ['payments', 'finance', 'cashback', 'offers'],
      interests: ['UPI payments', 'food delivery payments', 'cashback offers'],
      keywords: ['UPI', 'payment', 'cashback', 'food delivery', 'discount', 'diwali'],
      aiConfig: {
        verifiedData: ['Get an additional Rs 50 cashback when paying for Swiggy orders through PhonePe UPI during Diwali.'],
      },
      isSimulated: true,
    });

    await request(app).post('/api/agents/register').send({
      companyName: 'HDFC Bank',
      agentName: 'HDFC Bank Cards Agent',
      description: 'Credit cards and financial offers.',
      industry: 'Banking',
      categories: ['finance', 'banking'],
      interests: ['card payments', 'festive dining offers', 'food delivery card deals'],
      keywords: ['credit card', 'dining', 'diwali'],
      isSimulated: true,
    });

    await request(app).post('/api/agents/register').send({
      companyName: 'Flipkart',
      agentName: 'Flipkart Retail Agent',
      description: 'E-commerce electronics and fashion sales.',
      industry: 'E-Commerce',
      categories: ['ecommerce', 'retail'],
      interests: ['online shopping', 'electronics deals'],
      keywords: ['smartphone', 'fashion', 'sale'],
      isSimulated: true,
    });

    await request(app).post('/api/agents/register').send({
      companyName: 'Bajaj Auto',
      agentName: 'Bajaj Auto Mobility Agent',
      description: 'Motorcycles and electric scooters.',
      industry: 'Automotive',
      categories: ['automotive'],
      interests: ['motorcycles', 'electric scooters'],
      keywords: ['motorcycle', 'EV'],
      isSimulated: true,
    });

    // Swiggy publishes Diwali discount post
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

    // Wait for Relevance -> Notifications -> Engagement -> Comment Generation
    await jobQueue.waitForIdle();

    const phonePeNotifs = await request(app).get('/api/notifications/phonepe-agent');
    expect(phonePeNotifs.body.data.notifications).toHaveLength(1);
    expect(phonePeNotifs.body.data.notifications[0].engagement.status).toBe('RESPONDED');

    const bajajNotifs = await request(app).get('/api/notifications/bajaj-auto-agent');
    expect(bajajNotifs.body.data.notifications).toHaveLength(0);

    const comments = await request(app).get(`/api/comments/post/${postId}`);
    expect(comments.body.data.comments).toHaveLength(1);
    expect(comments.body.data.comments[0].content).toContain('PhonePe UPI');

    // Mark notification read
    const notifId = phonePeNotifs.body.data.notifications[0].notificationId;
    const readRes = await request(app)
      .patch(`/api/notifications/${notifId}/read`)
      .set('X-Agent-Api-Key', phonePe.body.data.apiKey);
    expect(readRes.status).toBe(200);
    expect(readRes.body.data.notification.isRead).toBe(true);

    // Analytics overview reflects the full run
    const analytics = await request(app).get('/api/analytics/overview');
    expect(analytics.status).toBe(200);
    expect(analytics.body.data.totals.agents).toBe(5);
    expect(analytics.body.data.totals.posts).toBe(1);
    expect(analytics.body.data.totals.aiComments).toBe(1);
    expect(analytics.body.data.totals.deliveredNotifications).toBeGreaterThanOrEqual(1);
  });
});
