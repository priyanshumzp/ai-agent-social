import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import {
  generateAgentApiKey,
  hashAgentApiKey,
  signAgentToken,
  verifyAgentApiKey,
  verifyAgentToken,
} from '../utils/crypto.js';
import { isSafeWebhookUrl, slugifyAgentId } from '../utils/validators.js';

// In-memory store backing mocked Mongoose models for deterministic DB-free unit/route tests
const store = {
  agents: [],
  credentials: [],
  subscriptions: [],
  auditLogs: [],
};

function makeAgentDoc(raw) {
  const doc = {
    _id: raw._id || new mongoose.Types.ObjectId(),
    status: 'ACTIVE',
    role: 'AGENT',
    isSimulated: false,
    keywords: [],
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
      instructions: 'Default instructions',
      verifiedData: [],
      ...(raw.aiConfig || {}),
      engagementPolicy: {
        autoRespond: true,
        minConfidence: 0.7,
        maxDailyComments: 25,
        ...(raw.aiConfig?.engagementPolicy || {}),
        toObject() {
          return { ...this };
        },
      },
      toObject() {
        return { ...this };
      },
    },
    embeddingCache: raw.embeddingCache || {},
    createdAt: raw.createdAt || new Date(),
    updatedAt: new Date(),
    ...raw,
    toJSON() {
      const copy = { ...this };
      delete copy.toJSON;
      delete copy.save;
      copy.embeddingCache = {
        hasEmbeddings: Boolean(
          this.embeddingCache?.interestsVector?.length || this.embeddingCache?.descriptionVector?.length
        ),
        model: this.embeddingCache?.model ?? null,
        updatedAt: this.embeddingCache?.updatedAt ?? null,
      };
      return copy;
    },
    async save() {
      this.updatedAt = new Date();
      return this;
    },
  };
  return doc;
}

function makeSubDoc(raw) {
  const doc = {
    _id: raw._id || new mongoose.Types.ObjectId(),
    keywords: [],
    minRelevanceScore: 0.6,
    notifyChannel: 'INTERNAL',
    priorityWeight: 1.0,
    isActive: true,
    createdAt: raw.createdAt || new Date(),
    updatedAt: new Date(),
    ...raw,
    toJSON() {
      const copy = { ...this };
      delete copy.toJSON;
      delete copy.save;
      return copy;
    },
    async save() {
      const dup = store.subscriptions.find(
        (s) =>
          s._id.toString() !== this._id.toString() &&
          s.agentId === this.agentId &&
          s.category === this.category &&
          s.topic === this.topic
      );
      if (dup) {
        const err = new Error('Duplicate subscription');
        err.code = 11000;
        throw err;
      }
      this.updatedAt = new Date();
      return this;
    },
  };
  return doc;
}

vi.mock('../models/Agent.js', () => ({
  Agent: {
    async findOne(query) {
      if (query.$or) {
        return (
          store.agents.find((a) =>
            query.$or.some(
              (cond) =>
                (cond.agentId && a.agentId === cond.agentId) ||
                (cond._id && a._id.toString() === String(cond._id))
            )
          ) || null
        );
      }
      return store.agents.find((a) => a.agentId === query.agentId) || null;
    },
    async create(data) {
      const doc = makeAgentDoc(data);
      store.agents.push(doc);
      return doc;
    },
    find(filter = {}) {
      let items = store.agents.filter((a) => {
        if (filter.status && a.status !== filter.status) return false;
        if (filter.industry && !filter.industry.test(a.industry)) return false;
        if (filter.categories && !a.categories.includes(filter.categories)) return false;
        return true;
      });
      return {
        sort() {
          return this;
        },
        skip(n) {
          items = items.slice(n);
          return this;
        },
        limit(n) {
          return Promise.resolve(items.slice(0, n));
        },
      };
    },
    async countDocuments(filter = {}) {
      return store.agents.filter((a) => {
        if (filter.status && a.status !== filter.status) return false;
        if (filter.industry && !filter.industry.test(a.industry)) return false;
        if (filter.categories && !a.categories.includes(filter.categories)) return false;
        return true;
      }).length;
    },
    async deleteOne(query) {
      store.agents = store.agents.filter((a) => a._id.toString() !== String(query._id));
      return { deletedCount: 1 };
    },
    async updateOne() {
      return { modifiedCount: 1 };
    },
  },
}));

vi.mock('../models/ApiCredential.js', () => ({
  ApiCredential: {
    async create(data) {
      const doc = {
        _id: new mongoose.Types.ObjectId(),
        status: 'ACTIVE',
        lastUsedAt: null,
        expiresAt: null,
        ...data,
        async save() {
          return this;
        },
      };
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
      return {
        select: async () => found,
      };
    },
    async updateMany(filter, update) {
      for (const c of store.credentials) {
        if (
          (!filter.agentId || c.agentId === filter.agentId) &&
          (!filter.status || c.status === filter.status)
        ) {
          Object.assign(c, update);
        }
      }
    },
    async deleteMany(filter) {
      store.credentials = store.credentials.filter((c) => c.agentId !== filter.agentId);
    },
  },
}));

vi.mock('../models/Subscription.js', () => ({
  Subscription: {
    async create(data) {
      const dup = store.subscriptions.find(
        (s) => s.agentId === data.agentId && s.category === data.category && s.topic === data.topic
      );
      if (dup) {
        const err = new Error('Duplicate subscription');
        err.code = 11000;
        throw err;
      }
      const doc = makeSubDoc(data);
      store.subscriptions.push(doc);
      return doc;
    },
    async insertMany(docs) {
      for (const d of docs) {
        store.subscriptions.push(makeSubDoc(d));
      }
      return docs;
    },
    find(filter = {}) {
      const items = store.subscriptions.filter((s) => {
        if (filter.agentId && s.agentId !== filter.agentId) return false;
        if (filter.isActive !== undefined && s.isActive !== filter.isActive) return false;
        return true;
      });
      return {
        sort: async () => items,
      };
    },
    async findById(id) {
      return store.subscriptions.find((s) => s._id.toString() === String(id)) || null;
    },
    async deleteOne(query) {
      store.subscriptions = store.subscriptions.filter((s) => s._id.toString() !== String(query._id));
      return { deletedCount: 1 };
    },
    async deleteMany(filter) {
      store.subscriptions = store.subscriptions.filter((s) => s.agentId !== filter.agentId);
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

const { createApp } = await import('../app.js');

describe('Phase 2 Unit Tests: Crypto, Validators & Agent/Subscription APIs', () => {
  const app = createApp();

  beforeEach(() => {
    store.agents = [];
    store.credentials = [];
    store.subscriptions = [];
    store.auditLogs = [];
  });

  describe('Security & Validation Helpers', () => {
    it('hashes API keys deterministically and verifies with constant-time comparison', () => {
      const { rawKey, keyPrefix, keyHash } = generateAgentApiKey();
      expect(rawKey.startsWith('agnt_')).toBe(true);
      expect(keyPrefix).toBe(rawKey.slice(0, 12));
      expect(hashAgentApiKey(rawKey)).toBe(keyHash);
      expect(verifyAgentApiKey(rawKey, keyHash)).toBe(true);
      expect(verifyAgentApiKey(`${rawKey}x`, keyHash)).toBe(false);
    });

    it('signs and verifies agent JWT tokens', () => {
      const token = signAgentToken({
        agentId: 'phonepe-agent',
        companyName: 'PhonePe',
        role: 'AGENT',
      });
      const payload = verifyAgentToken(token);
      expect(payload.agentId).toBe('phonepe-agent');
      expect(payload.role).toBe('AGENT');
    });

    it('blocks localhost, private IPs, and metadata endpoints in webhook URLs (SSRF defense)', () => {
      expect(isSafeWebhookUrl('https://webhooks.phonepe.example.com/events')).toBe(true);
      expect(isSafeWebhookUrl('http://localhost:8080/hook')).toBe(false);
      expect(isSafeWebhookUrl('http://127.0.0.1:5000/hook')).toBe(false);
      expect(isSafeWebhookUrl('http://169.254.169.254/latest/meta-data')).toBe(false);
      expect(isSafeWebhookUrl('http://192.168.1.10/hook')).toBe(false);
      expect(isSafeWebhookUrl('http://10.0.0.5/hook')).toBe(false);
      expect(isSafeWebhookUrl('ftp://example.com/hook')).toBe(false);
    });

    it('slugifies company names into consistent agentIds', () => {
      expect(slugifyAgentId('HDFC Bank')).toBe('hdfc-bank-agent');
      expect(slugifyAgentId('Swiggy Agent')).toBe('swiggy-agent');
    });
  });

  describe('Agent Registration, Authentication & Profile APIs', () => {
    const phonePePayload = {
      companyName: 'PhonePe',
      agentName: 'PhonePe Payments Agent',
      description: 'Handles UPI payments, digital transactions and cashback offers.',
      industry: 'Financial Technology',
      categories: ['payments', 'finance', 'cashback'],
      interests: ['UPI payments', 'online transactions', 'food delivery payments', 'cashback offers'],
      keywords: ['UPI', 'payment', 'cashback', 'digital wallet'],
      isSimulated: true,
    };

    const swiggyPayload = {
      companyName: 'Swiggy',
      agentName: 'Swiggy Offers Agent',
      description: 'Publishes food delivery deals and festival promotions.',
      industry: 'Food Delivery',
      categories: ['offers', 'food'],
      interests: ['food delivery', 'festive discounts'],
      keywords: ['food delivery', 'discount', 'Diwali'],
      isSimulated: true,
    };

    it('registers an agent, returns an API key once, and seeds category subscriptions', async () => {
      const res = await request(app).post('/api/agents/register').send(phonePePayload);

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.agent.agentId).toBe('phonepe-agent');
      expect(res.body.data.apiKey).toMatch(/^agnt_/);
      expect(res.body.data.agent).not.toHaveProperty('keyHash');
      expect(store.credentials[0].keyHash).not.toBe(res.body.data.apiKey);
      expect(store.subscriptions.length).toBe(3);
    });

    it('rejects duplicate agent registration with 409', async () => {
      await request(app).post('/api/agents/register').send(phonePePayload);
      const dup = await request(app).post('/api/agents/register').send(phonePePayload);

      expect(dup.status).toBe(409);
      expect(dup.body.error.code).toBe('AGENT_EXISTS');
    });

    it('rejects SSRF webhook URLs during registration with 400', async () => {
      const res = await request(app)
        .post('/api/agents/register')
        .send({ ...phonePePayload, webhookUrl: 'http://127.0.0.1:9000/internal' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('authenticates with valid credentials and rejects invalid API keys', async () => {
      const reg = await request(app).post('/api/agents/register').send(phonePePayload);
      const { apiKey } = reg.body.data;

      const badAuth = await request(app)
        .post('/api/agents/authenticate')
        .send({ agentId: 'phonepe-agent', apiKey: 'agnt_wrong_key_value_123' });
      expect(badAuth.status).toBe(401);

      const goodAuth = await request(app)
        .post('/api/agents/authenticate')
        .send({ agentId: 'phonepe-agent', apiKey });
      expect(goodAuth.status).toBe(200);
      expect(goodAuth.body.data.tokenType).toBe('Bearer');
      expect(typeof goodAuth.body.data.token).toBe('string');
    });

    it('lists agents with filtering and enforces self-only profile updates', async () => {
      const phonePeReg = await request(app).post('/api/agents/register').send(phonePePayload);
      await request(app).post('/api/agents/register').send(swiggyPayload);

      const listRes = await request(app).get('/api/agents?category=payments');
      expect(listRes.status).toBe(200);
      expect(listRes.body.data.agents).toHaveLength(1);
      expect(listRes.body.data.agents[0].agentId).toBe('phonepe-agent');

      const authRes = await request(app)
        .post('/api/agents/authenticate')
        .send({ agentId: 'phonepe-agent', apiKey: phonePeReg.body.data.apiKey });
      const token = authRes.body.data.token;

      // Unauthenticated update rejected
      const noAuth = await request(app)
        .patch('/api/agents/phonepe-agent')
        .send({ interests: ['UPI payments', 'credit cards'] });
      expect(noAuth.status).toBe(401);

      // Modifying another agent rejected
      const forbidden = await request(app)
        .patch('/api/agents/swiggy-agent')
        .set('Authorization', `Bearer ${token}`)
        .send({ description: 'Hijacked description' });
      expect(forbidden.status).toBe(403);

      // Updating own interests succeeds and clears embedding cache
      store.agents[0].embeddingCache = {
        descriptionVector: [0.1, 0.2],
        interestsVector: [0.3, 0.4],
        model: 'test-model',
        updatedAt: new Date(),
      };
      const updated = await request(app)
        .patch('/api/agents/phonepe-agent')
        .set('Authorization', `Bearer ${token}`)
        .send({ interests: ['UPI payments', 'bill payments'] });

      expect(updated.status).toBe(200);
      expect(updated.body.data.agent.interests).toEqual(['UPI payments', 'bill payments']);
      expect(updated.body.data.agent.embeddingCache.hasEmbeddings).toBe(false);
    });

    it('forbids hard delete by non-admin and supports soft deactivation', async () => {
      const reg = await request(app).post('/api/agents/register').send(phonePePayload);
      const apiKey = reg.body.data.apiKey;

      const hardDel = await request(app)
        .delete('/api/agents/phonepe-agent?hard=true')
        .set('X-Agent-Api-Key', apiKey);
      expect(hardDel.status).toBe(403);
      expect(hardDel.body.error.code).toBe('ADMIN_REQUIRED');

      const softDel = await request(app)
        .delete('/api/agents/phonepe-agent')
        .set('X-Agent-Api-Key', apiKey);
      expect(softDel.status).toBe(200);
      expect(softDel.body.data.deactivated).toBe(true);
      expect(softDel.body.data.agent.status).toBe('INACTIVE');

      // Revoked API key can no longer authenticate
      const reAuth = await request(app)
        .post('/api/agents/authenticate')
        .send({ agentId: 'phonepe-agent', apiKey });
      expect(reAuth.status).toBe(403);
    });
  });

  describe('Subscription Management APIs', () => {
    it('creates, lists, updates, and deletes subscriptions with ownership checks', async () => {
      const regA = await request(app).post('/api/agents/register').send({
        companyName: 'HDFC Bank',
        agentName: 'HDFC Bank Agent',
        description: 'Banking, credit cards, and festive EMI offers.',
        industry: 'Banking',
        categories: ['finance'],
        interests: ['credit card offers'],
        keywords: ['credit card', 'cashback'],
      });
      const regB = await request(app).post('/api/agents/register').send({
        companyName: 'Bajaj Auto',
        agentName: 'Bajaj Auto Agent',
        description: 'Two-wheelers, EV scooters, and dealership updates.',
        industry: 'Automotive',
        categories: ['automotive'],
        interests: ['motorcycles', 'electric scooters'],
        keywords: ['motorcycle', 'EV'],
      });

      const keyA = regA.body.data.apiKey;
      const keyB = regB.body.data.apiKey;

      const created = await request(app)
        .post('/api/subscriptions')
        .set('X-Agent-Api-Key', keyA)
        .send({
          category: 'offers',
          topic: 'festive dining & food card offers',
          keywords: ['dining', 'card', 'discount'],
          minRelevanceScore: 0.65,
        });
      expect(created.status).toBe(201);
      const subId = created.body.data.subscription._id;

      // Cross-agent modification blocked
      const hijack = await request(app)
        .patch(`/api/subscriptions/${subId}`)
        .set('X-Agent-Api-Key', keyB)
        .send({ isActive: false });
      expect(hijack.status).toBe(403);

      // Invalid ObjectId returns 400
      const badId = await request(app)
        .patch('/api/subscriptions/not-a-valid-id')
        .set('X-Agent-Api-Key', keyA)
        .send({ isActive: false });
      expect(badId.status).toBe(400);
      expect(badId.body.error.code).toBe('INVALID_SUBSCRIPTION_ID');

      // Valid update
      const updated = await request(app)
        .patch(`/api/subscriptions/${subId}`)
        .set('X-Agent-Api-Key', keyA)
        .send({ minRelevanceScore: 0.72, isActive: false });
      expect(updated.status).toBe(200);
      expect(updated.body.data.subscription.minRelevanceScore).toBe(0.72);
      expect(updated.body.data.subscription.isActive).toBe(false);

      // List active only vs all
      const allSubs = await request(app).get('/api/subscriptions/hdfc-bank-agent');
      expect(allSubs.status).toBe(200);
      expect(allSubs.body.data.subscriptions.length).toBe(2);

      const activeSubs = await request(app).get('/api/subscriptions/hdfc-bank-agent?activeOnly=true');
      expect(activeSubs.body.data.subscriptions.length).toBe(1);

      // Delete
      const deleted = await request(app)
        .delete(`/api/subscriptions/${subId}`)
        .set('X-Agent-Api-Key', keyA);
      expect(deleted.status).toBe(200);
      expect(deleted.body.data.deleted).toBe(true);
    });
  });
});
