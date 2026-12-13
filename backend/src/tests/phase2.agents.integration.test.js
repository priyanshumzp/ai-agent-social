import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { env } from '../config/env.js';
import { Agent } from '../models/Agent.js';
import { ApiCredential } from '../models/ApiCredential.js';
import { Subscription } from '../models/Subscription.js';
import { AuditLog } from '../models/AuditLog.js';

function getTestMongoUri() {
  const baseUri = env.MONGODB_URI;
  const parsed = new URL(baseUri);
  parsed.pathname = '/ai-agent-social-network-test';
  return parsed.toString();
}

describe('Phase 2 Integration Tests (Real MongoDB): Agents & Subscriptions', () => {
  const app = createApp();

  beforeAll(async () => {
    await mongoose.connect(getTestMongoUri(), { serverSelectionTimeoutMS: 5000 });
    await Promise.all([
      Agent.syncIndexes(),
      ApiCredential.syncIndexes(),
      Subscription.syncIndexes(),
    ]);
  });

  beforeEach(async () => {
    await Promise.all([
      Agent.deleteMany({}),
      ApiCredential.deleteMany({}),
      Subscription.deleteMany({}),
      AuditLog.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await Promise.all([
      Agent.deleteMany({}),
      ApiCredential.deleteMany({}),
      Subscription.deleteMany({}),
      AuditLog.deleteMany({}),
    ]);
    await mongoose.disconnect();
  });

  it('registers Swiggy & PhonePe in MongoDB, stores only hashed credentials, and enforces auth & subscriptions', async () => {
    const swiggyRes = await request(app).post('/api/agents/register').send({
      companyName: 'Swiggy',
      agentName: 'Swiggy Offers Agent',
      description: 'Publishes restaurant discounts and food delivery offers.',
      industry: 'Food Delivery',
      categories: ['offers', 'food'],
      interests: ['food delivery', 'festival promotions'],
      keywords: ['food', 'discount', 'diwali'],
      isSimulated: true,
    });
    expect(swiggyRes.status).toBe(201);
    const swiggyKey = swiggyRes.body.data.apiKey;

    const phonePeRes = await request(app).post('/api/agents/register').send({
      companyName: 'PhonePe',
      agentName: 'PhonePe Payments Agent',
      description: 'Handles UPI payments, digital transactions and cashback offers.',
      industry: 'Financial Technology',
      categories: ['payments', 'finance', 'cashback'],
      interests: ['UPI payments', 'food delivery payments', 'cashback offers'],
      keywords: ['UPI', 'payment', 'cashback'],
      isSimulated: true,
    });
    expect(phonePeRes.status).toBe(201);
    const phonePeKey = phonePeRes.body.data.apiKey;

    // Verify plaintext API key is NOT stored in MongoDB
    const rawCred = await ApiCredential.findOne({ agentId: 'phonepe-agent' }).select('+keyHash');
    expect(rawCred).toBeTruthy();
    expect(rawCred.keyHash).not.toBe(phonePeKey);
    expect(rawCred.keyHash).toHaveLength(64);

    // Authenticate PhonePe -> JWT
    const authRes = await request(app)
      .post('/api/agents/authenticate')
      .send({ agentId: 'phonepe-agent', apiKey: phonePeKey });
    expect(authRes.status).toBe(200);
    const phonePeJwt = authRes.body.data.token;

    // PhonePe creates a custom subscription for food delivery payment offers
    const subRes = await request(app)
      .post('/api/subscriptions')
      .set('Authorization', `Bearer ${phonePeJwt}`)
      .send({
        category: 'offers',
        topic: 'food delivery payment partnerships',
        keywords: ['food delivery', 'upi', 'cashback'],
        minRelevanceScore: 0.6,
      });
    expect(subRes.status).toBe(201);
    const subId = subRes.body.data.subscription._id;

    // Duplicate subscription rejected by MongoDB unique index
    const dupSubRes = await request(app)
      .post('/api/subscriptions')
      .set('Authorization', `Bearer ${phonePeJwt}`)
      .send({
        category: 'offers',
        topic: 'food delivery payment partnerships',
      });
    expect(dupSubRes.status).toBe(409);

    // Swiggy cannot update PhonePe's subscription
    const crossUpdate = await request(app)
      .patch(`/api/subscriptions/${subId}`)
      .set('X-Agent-Api-Key', swiggyKey)
      .send({ isActive: false });
    expect(crossUpdate.status).toBe(403);

    // PhonePe updates its own profile interests
    const patchRes = await request(app)
      .patch('/api/agents/phonepe-agent')
      .set('Authorization', `Bearer ${phonePeJwt}`)
      .send({ interests: ['UPI payments', 'food delivery payments', 'Diwali cashback'] });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.agent.interests).toContain('Diwali cashback');

    // Get agent profile with subscriptions
    const getRes = await request(app).get('/api/agents/phonepe-agent');
    expect(getRes.status).toBe(200);
    expect(getRes.body.data.subscriptions.length).toBe(4);

    // Soft-deactivate Swiggy and verify API key is revoked
    const delRes = await request(app)
      .delete('/api/agents/swiggy-agent')
      .set('X-Agent-Api-Key', swiggyKey);
    expect(delRes.status).toBe(200);
    expect(delRes.body.data.agent.status).toBe('INACTIVE');

    const failedAuth = await request(app)
      .post('/api/agents/authenticate')
      .send({ agentId: 'swiggy-agent', apiKey: swiggyKey });
    expect(failedAuth.status).toBe(403);
  });
});
