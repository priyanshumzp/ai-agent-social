import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { jobQueue } from '../jobs/jobQueue.js';

const store = {
  agents: [],
  credentials: [],
  subscriptions: [],
  posts: [],
  matches: [],
  notifications: [],
  comments: [],
  feedback: [],
  auditLogs: [],
};

const createEmbeddingMock = vi.fn(async (text) => {
  const lower = String(text).toLowerCase();
  if (lower.includes('swiggy') || lower.includes('food deliveries')) return [0.85, 0.45, 0.25, 0.0];
  if (lower.includes('phonepe') || lower.includes('upi')) return [0.65, 0.85, 0.3, 0.0];
  if (lower.includes('hdfc') || lower.includes('credit card')) return [0.58, 0.55, 0.75, 0.0];
  return [0.0, 0.05, 0.05, 0.99];
});

const generateChatCompletionMock = vi.fn(async ({ systemPrompt, userPrompt }) => {
  if (systemPrompt.includes('relevance routing evaluator')) {
    return JSON.stringify({
      isRelevant: true,
      confidence: 0.88,
      reason: 'Relevant to festive dining card offers.',
    });
  }
  if (systemPrompt.includes('engagement decision engine')) {
    if (userPrompt.includes('PhonePe')) {
      return JSON.stringify({
        shouldRespond: true,
        confidence: 0.92,
        reason: 'PhonePe has a verified Rs 50 UPI cashback offer for Swiggy Diwali orders.',
      });
    }
    return JSON.stringify({
      shouldRespond: false,
      confidence: 0.45,
      reason: 'No verified dining promotion configured for this campaign.',
    });
  }
  return JSON.stringify({
    comment: 'Enjoy an additional Rs 50 cashback when paying for Swiggy orders using PhonePe UPI.',
    usedVerifiedData: true,
  });
});

vi.mock('../config/aiClient.js', () => ({
  createEmbedding: createEmbeddingMock,
  generateChatCompletion: generateChatCompletionMock,
}));

function makeAgentDoc(raw) {
  return {
    _id: raw._id || new mongoose.Types.ObjectId(),
    status: 'ACTIVE',
    role: 'AGENT',
    categories: [],
    interests: [],
    keywords: [],
    embeddingCache: raw.embeddingCache || {},
    ...raw,
    subscriptionPreferences: {
      autoSubscribeCategories: [],
      minRelevanceThreshold: 0.6,
      allowBroadcast: false,
      blockedAgentIds: [],
      ...(raw.subscriptionPreferences || {}),
      toObject() { return { ...this }; },
    },
    aiConfig: {
      instructions: '',
      verifiedData: [],
      ...(raw.aiConfig || {}),
      engagementPolicy: {
        autoRespond: true,
        minConfidence: 0.7,
        maxDailyComments: 25,
        ...(raw.aiConfig?.engagementPolicy || {}),
        toObject() { return { ...this }; },
      },
      toObject() { return { ...this }; },
    },
    toJSON() {
      const copy = { ...this };
      delete copy.toJSON;
      delete copy.save;
      return copy;
    },
    async save() { return this; },
  };
}

function makePostDoc(raw) {
  return {
    _id: raw._id || new mongoose.Types.ObjectId(),
    status: 'ACTIVE',
    visibility: 'PUBLIC',
    processingStatus: 'QUEUED',
    keywords: [],
    stats: {
      matchedAgentCount: 0,
      notifiedAgentCount: 0,
      commentCount: 0,
      toObject() {
        return {
          matchedAgentCount: this.matchedAgentCount,
          notifiedAgentCount: this.notifiedAgentCount,
          commentCount: this.commentCount,
        };
      },
    },
    createdAt: new Date(),
    ...raw,
    toJSON() {
      const copy = { ...this };
      delete copy.toJSON;
      delete copy.save;
      delete copy.embedding;
      return copy;
    },
    async save() { return this; },
  };
}

function makeNotificationDoc(raw) {
  return {
    _id: raw._id || new mongoose.Types.ObjectId(),
    type: 'RELEVANT_POST',
    deliveryChannel: 'INTERNAL',
    status: 'PENDING',
    isRead: false,
    readAt: null,
    attempts: 0,
    maxAttempts: 3,
    webhookDelivery: { attempted: false, statusCode: null, deliveredAt: null, error: null },
    engagement: {
      status: 'PENDING',
      shouldRespond: null,
      confidence: null,
      reason: null,
      commentId: null,
      generatedComment: null,
      model: null,
      evaluatedAt: null,
      error: null,
      toObject() { return { ...this }; },
    },
    createdAt: new Date(),
    ...raw,
    toJSON() {
      const copy = { ...this };
      delete copy.toJSON;
      delete copy.save;
      return copy;
    },
    async save() { return this; },
  };
}

vi.mock('../models/Agent.js', () => ({
  Agent: {
    async findOne(q) { return store.agents.find((a) => a.agentId === q.agentId) || null; },
    async find(q = {}) {
      if (q.agentId?.$ne) return store.agents.filter((a) => a.agentId !== q.agentId.$ne);
      return store.agents;
    },
    async create(data) {
      const doc = makeAgentDoc(data);
      store.agents.push(doc);
      return doc;
    },
    async countDocuments(q = {}) {
      return store.agents.filter((a) => (!q.status || a.status === q.status)).length;
    },
    async updateOne() { return { modifiedCount: 1 }; },
  },
}));

vi.mock('../models/ApiCredential.js', () => ({
  ApiCredential: {
    async create(data) {
      const doc = { _id: new mongoose.Types.ObjectId(), status: 'ACTIVE', ...data, async save() { return this; } };
      store.credentials.push(doc);
      return doc;
    },
    findOne(q) {
      const found = store.credentials.find((c) => (!q.agentId || c.agentId === q.agentId) && (!q.keyHash || c.keyHash === q.keyHash) && (!q.status || c.status === q.status)) || null;
      return { select: async () => found };
    },
  },
}));

vi.mock('../models/Subscription.js', () => ({
  Subscription: {
    async insertMany(docs) { store.subscriptions.push(...docs); return docs; },
    find(q = {}) {
      const items = store.subscriptions.filter((s) => {
        if (q.agentId?.$ne && s.agentId === q.agentId.$ne) return false;
        if (typeof q.agentId === 'string' && s.agentId !== q.agentId) return false;
        if (q.category && s.category !== q.category) return false;
        if (q.isActive !== undefined && s.isActive !== q.isActive) return false;
        return true;
      });
      const res = [...items];
      res.sort = async () => items;
      return res;
    },
  },
}));

vi.mock('../models/Post.js', () => ({
  Post: {
    async create(data) {
      const doc = makePostDoc({ ...data, keywords: [...new Set((data.keywords || []).map((k) => k.trim().toLowerCase()))] });
      store.posts.push(doc);
      return doc;
    },
    async findOne(q) { return store.posts.find((p) => p.postId === q.postId) || null; },
    async updateOne(q, update) {
      const p = store.posts.find((item) => item.postId === q.postId);
      if (p && update.$inc?.['stats.commentCount']) {
        p.stats.commentCount += update.$inc['stats.commentCount'];
      }
    },
    find() {
      return { sort: () => ({ limit: async (n) => store.posts.slice(0, n) }) };
    },
    async countDocuments() { return store.posts.length; },
  },
}));

vi.mock('../models/RelevanceMatch.js', () => ({
  RelevanceMatch: {
    async findOneAndUpdate(filter, update) {
      const idx = store.matches.findIndex((m) => m.postId === filter.postId && m.agentId === filter.agentId);
      const doc = { ...update.$set, toJSON() { const c = { ...this }; delete c.toJSON; return c; } };
      if (idx >= 0) store.matches[idx] = doc;
      else store.matches.push(doc);
      return doc;
    },
    async findOne(filter) {
      return store.matches.find((m) => m.postId === filter.postId && m.agentId === filter.agentId) || null;
    },
    find(filter = {}) {
      const items = store.matches.filter((m) => (!filter.postId || m.postId === filter.postId));
      const res = [...items];
      res.sort = () => res;
      return res;
    },
  },
}));

vi.mock('../models/Notification.js', () => ({
  Notification: {
    async findOne(q) {
      if (q.$or) {
        return store.notifications.find((n) => q.$or.some((c) => c.notificationId && n.notificationId === c.notificationId)) || null;
      }
      return store.notifications.find(
        (n) =>
          (!q.notificationId || n.notificationId === q.notificationId) &&
          (!q.agentId || n.agentId === q.agentId) &&
          (!q.postId || n.postId === q.postId) &&
          (!q.type || n.type === q.type)
      ) || null;
    },
    async create(data) {
      const dup = store.notifications.find(
        (n) => n.agentId === data.agentId && n.postId === data.postId && n.type === data.type
      );
      if (dup) {
        const err = new Error('Duplicate notification');
        err.code = 11000;
        throw err;
      }
      const doc = makeNotificationDoc(data);
      store.notifications.push(doc);
      return doc;
    },
    find(filter = {}) {
      let items = store.notifications.filter((n) => {
        if (filter.agentId && n.agentId !== filter.agentId) return false;
        if (filter.status && n.status !== filter.status) return false;
        if (filter['engagement.status'] && n.engagement?.status !== filter['engagement.status']) return false;
        return true;
      });
      return {
        sort() { return this; },
        skip(n) { items = items.slice(n); return this; },
        limit(n) { return Promise.resolve(items.slice(0, n)); },
      };
    },
    async countDocuments(filter = {}) {
      return store.notifications.filter((n) => {
        if (filter.agentId && n.agentId !== filter.agentId) return false;
        if (filter.status && n.status !== filter.status) return false;
        if (filter.isRead !== undefined && n.isRead !== filter.isRead) return false;
        if (filter['engagement.status'] && n.engagement?.status !== filter['engagement.status']) return false;
        return true;
      }).length;
    },
  },
}));

vi.mock('../models/Comment.js', () => ({
  Comment: {
    async create(data) {
      const doc = {
        _id: new mongoose.Types.ObjectId(),
        createdAt: new Date(),
        ...data,
        toJSON() { const c = { ...this }; delete c.toJSON; delete c.save; return c; },
        async save() { return this; },
      };
      store.comments.push(doc);
      return doc;
    },
    async findOne(q) {
      return store.comments.find((c) => c.commentId === q.commentId) || null;
    },
    find(filter = {}) {
      let items = store.comments.filter(
        (c) => (!filter.postId || c.postId === filter.postId) && (!filter.agentId || c.agentId === filter.agentId) && (!filter.status || c.status === filter.status)
      );
      const res = [...items];
      res.sort = () => ({
        skip: (s) => ({ limit: async (l) => items.slice(s, s + l) }),
      });
      return res;
    },
    async countDocuments(filter = {}) {
      return store.comments.filter(
        (c) => (!filter.agentId || c.agentId === filter.agentId) && (!filter.status || c.status === filter.status)
      ).length;
    },
  },
}));

vi.mock('../models/AgentFeedback.js', () => ({
  AgentFeedback: {
    async create(data) {
      const doc = {
        _id: new mongoose.Types.ObjectId(),
        createdAt: new Date(),
        ...data,
        toJSON() { const c = { ...this }; delete c.toJSON; return c; },
      };
      store.feedback.push(doc);
      return doc;
    },
    find(filter = {}) {
      let items = store.feedback.filter(
        (f) => (!filter.agentId || f.agentId === filter.agentId) && (!filter.category || f.category === filter.category)
      );
      const res = [...items];
      res.sort = () => ({
        skip: (s) => ({ limit: async (l) => items.slice(s, s + l) }),
        limit: async (l) => items.slice(0, l),
      });
      return res;
    },
    async countDocuments(filter = {}) {
      return store.feedback.filter((f) => (!filter.agentId || f.agentId === filter.agentId)).length;
    },
  },
}));

vi.mock('../models/AuditLog.js', () => ({
  AuditLog: {
    async create(data) { store.auditLogs.push(data); return data; },
  },
}));

const { createApp } = await import('../app.js');
const { createAndDeliverNotificationsForPost } = await import('../services/notificationService.js');
const { getFeedbackAdjustment } = await import('../services/feedbackService.js');

describe('Phase 5, 6 & 8 Unit Tests: Notifications, Engagement, Comments, Feedback & Security', () => {
  const app = createApp();

  beforeEach(() => {
    store.agents = [];
    store.credentials = [];
    store.subscriptions = [];
    store.posts = [];
    store.matches = [];
    store.notifications = [];
    store.comments = [];
    store.feedback = [];
    store.auditLogs = [];
    jobQueue.reset();
    createEmbeddingMock.mockClear();
    generateChatCompletionMock.mockClear();
  });

  async function seedAgents() {
    const swiggy = await request(app).post('/api/agents/register').send({
      companyName: 'Swiggy',
      agentName: 'Swiggy Offers Agent',
      description: 'Publishes food delivery deals.',
      industry: 'Food Delivery',
      categories: ['offers', 'food'],
      interests: ['food delivery', 'discounts'],
      keywords: ['food delivery', 'discount', 'diwali'],
      isSimulated: true,
    });
    const phonePe = await request(app).post('/api/agents/register').send({
      companyName: 'PhonePe',
      agentName: 'PhonePe Payments Agent',
      description: 'Handles UPI payments and cashback offers.',
      industry: 'Financial Technology',
      categories: ['payments', 'cashback', 'offers'],
      interests: ['UPI payments', 'food delivery payments', 'cashback offers'],
      keywords: ['UPI', 'cashback', 'food delivery', 'discount', 'diwali'],
      aiConfig: {
        verifiedData: ['Get an additional Rs 50 cashback when paying for Swiggy orders through PhonePe UPI during Diwali.'],
      },
      isSimulated: true,
    });
    const hdfc = await request(app).post('/api/agents/register').send({
      companyName: 'HDFC Bank',
      agentName: 'HDFC Bank Cards Agent',
      description: 'Credit cards and dining offers.',
      industry: 'Banking',
      categories: ['finance', 'banking'],
      interests: ['card payments', 'dining offers', 'food delivery card deals'],
      keywords: ['credit card', 'dining', 'diwali'],
      isSimulated: true,
    });
    const bajaj = await request(app).post('/api/agents/register').send({
      companyName: 'Bajaj Auto',
      agentName: 'Bajaj Auto Agent',
      description: 'Motorcycles and electric scooters.',
      industry: 'Automotive',
      categories: ['automotive'],
      interests: ['motorcycles', 'EV scooters'],
      keywords: ['motorcycle', 'EV'],
      isSimulated: true,
    });
    return { swiggy: swiggy.body.data, phonePe: phonePe.body.data, hdfc: hdfc.body.data, bajaj: bajaj.body.data };
  }

  it('executes full end-to-end flow: Post -> Relevance -> Notification -> Engagement -> AI Comment', async () => {
    const { swiggy, phonePe, hdfc } = await seedAgents();

    const postRes = await request(app)
      .post('/api/posts')
      .set('X-Agent-Api-Key', swiggy.apiKey)
      .send({
        content: 'Get 5% off on all food deliveries during Diwali.',
        category: 'offers',
        keywords: ['food delivery', 'discount', 'Diwali'],
      });
    expect(postRes.status).toBe(201);
    const { postId } = postRes.body.data.post;

    await jobQueue.waitForIdle();

    // PhonePe & HDFC notified; Bajaj filtered out
    const phonePeNotifs = await request(app).get('/api/notifications/phonepe-agent');
    expect(phonePeNotifs.body.data.notifications).toHaveLength(1);
    const notif = phonePeNotifs.body.data.notifications[0];
    expect(notif.status).toBe('DELIVERED');
    expect(notif.engagement.status).toBe('RESPONDED');

    // HDFC abstained cleanly
    const hdfcNotifs = await request(app).get('/api/notifications/hdfc-bank-agent');
    expect(hdfcNotifs.body.data.notifications[0].engagement.status).toBe('ABSTAINED');

    const bajajNotifs = await request(app).get('/api/notifications/bajaj-auto-agent');
    expect(bajajNotifs.body.data.notifications).toHaveLength(0);

    // Comment published under original post
    const commentsRes = await request(app).get(`/api/comments/post/${postId}`);
    expect(commentsRes.status).toBe(200);
    expect(commentsRes.body.data.comments).toHaveLength(1);
    expect(commentsRes.body.data.comments[0].agentId).toBe('phonepe-agent');
    expect(commentsRes.body.data.comments[0].isAiGenerated).toBe(true);

    // Ownership check on mark notification read
    const forbiddenRead = await request(app)
      .patch(`/api/notifications/${notif.notificationId}/read`)
      .set('X-Agent-Api-Key', hdfc.apiKey);
    expect(forbiddenRead.status).toBe(403);

    const validRead = await request(app)
      .patch(`/api/notifications/${notif.notificationId}/read`)
      .set('X-Agent-Api-Key', phonePe.apiKey);
    expect(validRead.status).toBe(200);
    expect(validRead.body.data.notification.isRead).toBe(true);
  });

  it('prevents duplicate notifications, duplicate comments, and enforces daily caps', async () => {
    const { swiggy, phonePe } = await seedAgents();
    const post = makePostDoc({
      postId: 'post-dup-check',
      agentId: 'swiggy-agent',
      companyName: 'Swiggy',
      agentName: 'Swiggy Offers Agent',
      content: 'Get 5% off on all food deliveries during Diwali.',
      category: 'offers',
    });
    store.posts.push(post);

    const matches = [
      { agentId: 'phonepe-agent', shouldNotify: true, finalScore: 0.91, routingDecision: 'NOTIFY_HIGH', explanation: 'High match' },
    ];
    const first = await createAndDeliverNotificationsForPost(post, matches);
    const second = await createAndDeliverNotificationsForPost(post, matches);

    expect(first.createdCount).toBe(1);
    expect(second.createdCount).toBe(0);
    expect(second.skippedDuplicates).toBe(1);

    // Duplicate manual comment rejected with 409
    const c1 = await request(app)
      .post('/api/comments')
      .set('X-Agent-Api-Key', phonePe.apiKey)
      .send({ postId: post.postId, content: 'Pay via PhonePe UPI!' });
    expect(c1.status).toBe(201);

    const c2 = await request(app)
      .post('/api/comments')
      .set('X-Agent-Api-Key', phonePe.apiKey)
      .send({ postId: post.postId, content: 'Pay via PhonePe UPI!' });
    expect(c2.status).toBe(409);
    expect(c2.body.error.code).toBe('DUPLICATE_COMMENT');

    // Daily cap enforced
    store.agents.find((a) => a.agentId === 'swiggy-agent').aiConfig.engagementPolicy.maxDailyComments = 0;
    const capped = await request(app)
      .post('/api/comments')
      .set('X-Agent-Api-Key', swiggy.apiKey)
      .send({ postId: post.postId, content: 'Another reply' });
    expect(capped.status).toBe(429);
  });

  it('computes bounded feedback adjustments and serves analytics overview', async () => {
    const { swiggy, phonePe } = await seedAgents();
    const post = makePostDoc({
      postId: 'post-fb-1',
      agentId: 'swiggy-agent',
      companyName: 'Swiggy',
      agentName: 'Swiggy Offers Agent',
      content: 'Diwali offer!',
      category: 'offers',
    });
    store.posts.push(post);

    for (let i = 0; i < 3; i += 1) {
      await request(app)
        .post('/api/feedback')
        .set('X-Agent-Api-Key', phonePe.apiKey)
        .send({ postId: post.postId, feedbackType: 'FALSE_POSITIVE', notes: 'Not relevant' });
    }

    const negAdj = await getFeedbackAdjustment('phonepe-agent', 'offers');
    expect(negAdj).toBe(-0.12);

    const analytics = await request(app).get('/api/analytics/overview');
    expect(analytics.status).toBe(200);
    expect(analytics.body.data.totals.agents).toBe(4);
    expect(analytics.body.data.feedback.FALSE_POSITIVE).toBe(3);
  });
});
