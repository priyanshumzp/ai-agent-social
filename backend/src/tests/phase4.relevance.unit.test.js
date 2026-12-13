import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { cosineSimilarity } from '../utils/similarity.js';
import { jobQueue } from '../jobs/jobQueue.js';

const store = {
  agents: [],
  credentials: [],
  subscriptions: [],
  posts: [],
  matches: [],
  auditLogs: [],
};

// Deterministic 4D embeddings to model semantic similarity cleanly in unit tests:
// [food/delivery, payments/upi, banking/cards, automotive/ev]
const mockEmbeddingVectors = new Map();
const createEmbeddingMock = vi.fn(async (text) => {
  const lower = String(text).toLowerCase();
  if (lower.includes('swiggy') || lower.includes('food deliveries during diwali')) {
    return [0.85, 0.45, 0.25, 0.0];
  }
  if (lower.includes('phonepe') || lower.includes('upi payments')) {
    return [0.65, 0.85, 0.3, 0.0];
  }
  if (lower.includes('hdfc') || lower.includes('credit card')) {
    return [0.58, 0.55, 0.75, 0.0];
  }
  if (lower.includes('bajaj') || lower.includes('motorcycle') || lower.includes('scooter')) {
    return [0.0, 0.05, 0.05, 0.99];
  }
  return mockEmbeddingVectors.get(text) || [0.3, 0.3, 0.3, 0.3];
});

const generateChatCompletionMock = vi.fn(async ({ userPrompt }) => {
  if (userPrompt.includes('HDFC Bank')) {
    return JSON.stringify({
      isRelevant: true,
      confidence: 0.86,
      reason: 'Swiggy Diwali food discounts align with HDFC Bank credit card festive dining offers.',
    });
  }
  return JSON.stringify({
    isRelevant: false,
    confidence: 0.24,
    reason: 'Post content is outside the target agent domain.',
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
      toObject() {
        return { ...this };
      },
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
      },
      toObject() {
        return { ...this };
      },
    },
    toJSON() {
      const copy = { ...this };
      delete copy.toJSON;
      delete copy.save;
      return copy;
    },
    async save() {
      return this;
    },
  };
}

function makeSubDoc(raw) {
  return {
    _id: raw._id || new mongoose.Types.ObjectId(),
    keywords: [],
    minRelevanceScore: 0.6,
    notifyChannel: 'INTERNAL',
    isActive: true,
    ...raw,
    toJSON() {
      const copy = { ...this };
      delete copy.toJSON;
      return copy;
    },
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
    async save() {
      return this;
    },
  };
}

vi.mock('../models/Agent.js', () => ({
  Agent: {
    async findOne(query) {
      return store.agents.find((a) => a.agentId === query.agentId) || null;
    },
    async find(query = {}) {
      if (query.agentId?.$ne) {
        return store.agents.filter((a) => a.agentId !== query.agentId.$ne);
      }
      return store.agents;
    },
    async create(data) {
      const doc = makeAgentDoc(data);
      store.agents.push(doc);
      return doc;
    },
    async updateOne() {
      return { modifiedCount: 1 };
    },
  },
}));

vi.mock('../models/ApiCredential.js', () => ({
  ApiCredential: {
    async create(data) {
      const doc = { _id: new mongoose.Types.ObjectId(), status: 'ACTIVE', ...data, async save() { return this; } };
      store.credentials.push(doc);
      return doc;
    },
    findOne(query) {
      const found =
        store.credentials.find(
          (c) =>
            (!query.agentId || c.agentId === query.agentId) &&
            (!query.keyHash || c.keyHash === query.keyHash) &&
            (!query.status || c.status === query.status)
        ) || null;
      return { select: async () => found };
    },
  },
}));

vi.mock('../models/Subscription.js', () => ({
  Subscription: {
    async insertMany(docs) {
      for (const d of docs) store.subscriptions.push(makeSubDoc(d));
      return docs;
    },
    async create(data) {
      const doc = makeSubDoc(data);
      store.subscriptions.push(doc);
      return doc;
    },
    find(query = {}) {
      const items = store.subscriptions.filter((s) => {
        if (query.agentId?.$ne && s.agentId === query.agentId.$ne) return false;
        if (typeof query.agentId === 'string' && s.agentId !== query.agentId) return false;
        if (query.isActive !== undefined && s.isActive !== query.isActive) return false;
        return true;
      });
      const result = [...items];
      result.sort = async () => items;
      return result;
    },
  },
}));

vi.mock('../models/Post.js', () => ({
  Post: {
    async create(data) {
      const doc = makePostDoc({
        ...data,
        keywords: [...new Set((data.keywords || []).map((k) => k.trim().toLowerCase()))],
      });
      store.posts.push(doc);
      return doc;
    },
    async findOne(query) {
      return store.posts.find((p) => p.postId === query.postId) || null;
    },
  },
}));

vi.mock('../models/RelevanceMatch.js', () => ({
  RelevanceMatch: {
    async findOneAndUpdate(filter, update) {
      const idx = store.matches.findIndex(
        (m) => m.postId === filter.postId && m.agentId === filter.agentId
      );
      const doc = {
        ...update.$set,
        createdAt: new Date(),
        toJSON() {
          const copy = { ...this };
          delete copy.toJSON;
          return copy;
        },
      };
      if (idx >= 0) store.matches[idx] = doc;
      else store.matches.push(doc);
      return doc;
    },
    find(filter = {}) {
      let items = store.matches.filter((m) => {
        if (filter.postId && m.postId !== filter.postId) return false;
        if (filter.agentId && m.agentId !== filter.agentId) return false;
        if (filter.shouldNotify !== undefined && m.shouldNotify !== filter.shouldNotify) return false;
        return true;
      });
      return {
        sort() {
          items = [...items].sort((a, b) => (b.finalScore ?? 0) - (a.finalScore ?? 0));
          return this;
        },
        skip(n) {
          items = items.slice(n);
          return this;
        },
        limit(n) {
          return Promise.resolve(items.slice(0, n));
        },
        then(resolve) {
          return Promise.resolve(items).then(resolve);
        },
      };
    },
    async countDocuments(filter = {}) {
      return store.matches.filter((m) => {
        if (filter.postId && m.postId !== filter.postId) return false;
        if (filter.agentId && m.agentId !== filter.agentId) return false;
        if (filter.shouldNotify !== undefined && m.shouldNotify !== filter.shouldNotify) return false;
        return true;
      }).length;
    },
  },
}));

vi.mock('../models/AuditLog.js', () => ({
  AuditLog: {
    async create(data) {
      store.auditLogs.push(data);
      return data;
    },
  },
}));

vi.mock('../services/notificationService.js', () => ({
  createAndDeliverNotificationsForPost: vi.fn(async () => ({
    createdCount: 0,
    deliveredCount: 0,
    skippedDuplicates: 0,
    notifications: [],
  })),
  registerNotificationJobs: vi.fn(),
  setNotificationEngagementTrigger: vi.fn(),
}));

vi.mock('../services/engagementService.js', () => ({
  registerEngagementJobs: vi.fn(),
  enqueueEngagementEvaluation: vi.fn(),
}));

vi.mock('../services/feedbackService.js', () => ({
  getFeedbackAdjustment: vi.fn(async () => 0),
}));

const { createApp } = await import('../app.js');
const { evaluatePostRelevance } = await import('../services/relevanceService.js');

describe('Phase 4 Unit Tests: Cosine Similarity, Caching & Hybrid Relevance Routing', () => {
  const app = createApp();

  beforeEach(() => {
    store.agents = [];
    store.credentials = [];
    store.subscriptions = [];
    store.posts = [];
    store.matches = [];
    store.auditLogs = [];
    jobQueue.reset();
    createEmbeddingMock.mockClear();
    generateChatCompletionMock.mockClear();
  });

  describe('Cosine Similarity Utility', () => {
    it('computes normalized similarity and validates vector inputs', () => {
      expect(cosineSimilarity([1, 0, 0], [1, 0, 0])).toBe(1);
      expect(cosineSimilarity([1, 0, 0], [0, 1, 0])).toBe(0);
      expect(cosineSimilarity([0, 0, 0], [1, 2, 3])).toBe(0);
      expect(cosineSimilarity([1, 1], [1, 0])).toBeCloseTo(0.707107, 5);

      expect(() => cosineSimilarity([1, 2], [1, 2, 3])).toThrow(/dimension mismatch/i);
      expect(() => cosineSimilarity([], [])).toThrow(/empty/i);
    });
  });

  describe('Hybrid Relevance Matching & Routing Decisions', () => {
    async function seedScenarioAgents() {
      const swiggy = await request(app).post('/api/agents/register').send({
        companyName: 'Swiggy',
        agentName: 'Swiggy Offers Agent',
        description: 'Publishes restaurant discounts and food delivery deals.',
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
        interests: ['UPI payments', 'online transactions', 'food delivery payments', 'cashback offers'],
        keywords: ['UPI', 'payment', 'cashback', 'food delivery', 'discount', 'diwali'],
        isSimulated: true,
      });

      const hdfc = await request(app).post('/api/agents/register').send({
        companyName: 'HDFC Bank',
        agentName: 'HDFC Bank Cards Agent',
        description: 'Provides credit card offers, EMI deals and festive dining cashback.',
        industry: 'Banking',
        categories: ['finance', 'banking'],
        interests: ['card payments', 'festive dining offers', 'food delivery card deals'],
        keywords: ['credit card', 'dining', 'diwali'],
        isSimulated: true,
      });

      const bajaj = await request(app).post('/api/agents/register').send({
        companyName: 'Bajaj Auto',
        agentName: 'Bajaj Auto Mobility Agent',
        description: 'Publishes motorcycle launches, electric scooters and dealership updates.',
        industry: 'Automotive',
        categories: ['automotive'],
        interests: ['motorcycles', 'electric scooters', 'two-wheeler maintenance'],
        keywords: ['motorcycle', 'scooter', 'EV'],
        isSimulated: true,
      });

      return {
        swiggy: swiggy.body.data,
        phonePe: phonePe.body.data,
        hdfc: hdfc.body.data,
        bajaj: bajaj.body.data,
      };
    }

    it('matches PhonePe (high), evaluates HDFC (borderline LLM), filters out Bajaj Auto, and caches embeddings', async () => {
      const { swiggy } = await seedScenarioAgents();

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

      const relevanceRes = await request(app).get(`/api/relevance/post/${postId}`);
      expect(relevanceRes.status).toBe(200);

      const matches = relevanceRes.body.data.matches;
      const byAgent = Object.fromEntries(matches.map((m) => [m.agentId, m]));

      // PhonePe matched with high relevance
      expect(byAgent['phonepe-agent'].shouldNotify).toBe(true);
      expect(byAgent['phonepe-agent'].routingDecision).toBe('NOTIFY_HIGH');
      expect(byAgent['phonepe-agent'].finalScore).toBeGreaterThanOrEqual(0.8);

      // HDFC Bank landed in borderline range and was approved by LLM evaluator
      expect(byAgent['hdfc-bank-agent'].shouldNotify).toBe(true);
      expect(byAgent['hdfc-bank-agent'].routingDecision).toBe('NOTIFY_LLM_APPROVED');
      expect(byAgent['hdfc-bank-agent'].llmEvaluation.invoked).toBe(true);

      // Bajaj Auto was filtered out before semantic scoring (saving embedding calls)
      expect(byAgent['bajaj-auto-agent'].shouldNotify).toBe(false);
      expect(byAgent['bajaj-auto-agent'].routingDecision).toBe('FILTERED_OUT');

      const callsAfterFirstRun = createEmbeddingMock.mock.calls.length;
      // 1 post + 3 vectors * 2 eligible agents (PhonePe + HDFC) = 7 embedding calls; Bajaj skipped!
      expect(callsAfterFirstRun).toBe(7);

      // Re-evaluating the same post reuses cached post & agent embeddings (0 new embedding calls!)
      const reEvalRes = await request(app)
        .post('/api/relevance/evaluate')
        .set('X-Agent-Api-Key', swiggy.apiKey)
        .send({ postId });
      expect(reEvalRes.status).toBe(200);
      expect(createEmbeddingMock.mock.calls.length).toBe(callsAfterFirstRun);
    });

    it('excludes blocked agents and unsubscribed categories', async () => {
      const { swiggy, phonePe } = await seedScenarioAgents();

      // PhonePe blocks Swiggy
      await request(app)
        .patch('/api/agents/phonepe-agent')
        .set('X-Agent-Api-Key', phonePe.apiKey)
        .send({ subscriptionPreferences: { blockedAgentIds: ['swiggy-agent'] } });

      // Mark HDFC's offers subscription inactive (unsubscribed)
      store.subscriptions.push(
        makeSubDoc({
          agentId: 'hdfc-bank-agent',
          category: 'offers',
          topic: 'offers updates',
          isActive: false,
        })
      );

      const post = makePostDoc({
        postId: 'post-blocked-test',
        agentId: 'swiggy-agent',
        companyName: 'Swiggy',
        agentName: 'Swiggy Offers Agent',
        content: 'Get 5% off on all food deliveries during Diwali.',
        category: 'offers',
        keywords: ['food delivery', 'discount'],
      });
      store.posts.push(post);

      const result = await evaluatePostRelevance(post);
      const byAgent = Object.fromEntries(result.matches.map((m) => [m.agentId, m]));

      expect(byAgent['phonepe-agent'].routingDecision).toBe('FILTERED_OUT');
      expect(byAgent['phonepe-agent'].explanation).toMatch(/blocked/i);
      expect(byAgent['hdfc-bank-agent'].routingDecision).toBe('FILTERED_OUT');
      expect(byAgent['hdfc-bank-agent'].explanation).toMatch(/unsubscribed/i);
    });

    it('rejects malformed LLM JSON responses instead of fabricating matches', async () => {
      await seedScenarioAgents();
      generateChatCompletionMock.mockResolvedValueOnce('NOT_VALID_JSON');

      const post = makePostDoc({
        postId: 'post-bad-llm',
        agentId: 'swiggy-agent',
        companyName: 'Swiggy',
        agentName: 'Swiggy Offers Agent',
        content: 'Get 5% off on all food deliveries during Diwali.',
        category: 'offers',
        keywords: ['food delivery', 'discount', 'diwali'],
      });
      store.posts.push(post);

      await expect(evaluatePostRelevance(post)).rejects.toThrow(/malformed JSON/i);
    });

    it('enforces ownership on manual relevance evaluation and returns agent match history', async () => {
      const { swiggy, phonePe } = await seedScenarioAgents();

      const postRes = await request(app)
        .post('/api/posts')
        .set('X-Agent-Api-Key', swiggy.apiKey)
        .send({
          content: 'Get 5% off on all food deliveries during Diwali.',
          category: 'offers',
          keywords: ['food delivery', 'discount', 'Diwali'],
        });
      const { postId } = postRes.body.data.post;
      await jobQueue.waitForIdle();

      const forbiddenEval = await request(app)
        .post('/api/relevance/evaluate')
        .set('X-Agent-Api-Key', phonePe.apiKey)
        .send({ postId });
      expect(forbiddenEval.status).toBe(403);

      const agentHistory = await request(app).get('/api/relevance/agent/phonepe-agent?matchedOnly=true');
      expect(agentHistory.status).toBe(200);
      expect(agentHistory.body.data.matches).toHaveLength(1);
      expect(agentHistory.body.data.matches[0].postId).toBe(postId);
    });
  });
});
