import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

export function hashAgentApiKey(rawKey) {
  return crypto.createHmac('sha256', env.AGENT_API_KEY_SECRET).update(rawKey).digest('hex');
}

export function generateAgentApiKey() {
  const randomPart = crypto.randomBytes(24).toString('base64url');
  const rawKey = `agnt_${randomPart}`;
  const keyPrefix = rawKey.slice(0, 12);
  const keyHash = hashAgentApiKey(rawKey);
  return { rawKey, keyPrefix, keyHash };
}

export function verifyAgentApiKey(rawKey, storedHash) {
  if (!rawKey || !storedHash) return false;
  const computedHex = hashAgentApiKey(rawKey);
  const a = Buffer.from(computedHex, 'hex');
  const b = Buffer.from(storedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function signAgentToken(agent) {
  return jwt.sign(
    {
      sub: agent.agentId,
      agentId: agent.agentId,
      companyName: agent.companyName,
      role: agent.role || 'AGENT',
    },
    env.JWT_SECRET,
    { expiresIn: '24h' }
  );
}

export function verifyAgentToken(token) {
  return jwt.verify(token, env.JWT_SECRET);
}
