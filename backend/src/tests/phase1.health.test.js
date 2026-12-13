import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';

describe('Phase 1: Backend API Foundation', () => {
  const app = createApp();

  it('GET / returns service discovery metadata', async () => {
    const res = await request(app).get('/');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.health).toBe('/api/health');
  });

  it('GET /api returns API metadata', async () => {
    const res = await request(app).get('/api');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.phase).toBeGreaterThanOrEqual(1);
  });

  it('GET /api/health reports database and AI provider status cleanly', async () => {
    const res = await request(app).get('/api/health');
    expect([200, 503]).toContain(res.status);
    expect(res.body).toHaveProperty('database.status');
    expect(res.body).toHaveProperty('ai.provider');
    expect(res.body).toHaveProperty('ai.chatModel');
    expect(res.body).toHaveProperty('ai.embeddingModel');
  });

  it('GET /api/unknown-route returns structured 404 JSON', async () => {
    const res = await request(app).get('/api/unknown-route');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('allows CORS for configured FRONTEND_URL and rejects unknown origins', async () => {
    const allowedRes = await request(app)
      .get('/api')
      .set('Origin', 'http://localhost:5173');
    expect(allowedRes.status).toBe(200);
    expect(allowedRes.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(allowedRes.headers['access-control-allow-credentials']).toBe('true');

    const blockedRes = await request(app)
      .get('/api')
      .set('Origin', 'https://unauthorized-origin.example.com');
    expect(blockedRes.headers['access-control-allow-origin']).toBeUndefined();
  });
});
