import { Agent } from '../models/Agent.js';
import { ApiCredential } from '../models/ApiCredential.js';
import { ApiError } from '../utils/ApiError.js';
import { hashAgentApiKey, verifyAgentApiKey, verifyAgentToken } from '../utils/crypto.js';

/**
 * Zod request body validation middleware.
 */
export function validateBody(schema) {
  return (req, _res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      }));
      return next(new ApiError(400, 'VALIDATION_ERROR', 'Invalid request payload', details));
    }
    req.validatedBody = result.data;
    return next();
  };
}

/**
 * Authenticates an agent via either:
 *   1. Authorization: Bearer <jwt>
 *   2. X-Agent-Api-Key: <raw_api_key>
 */
export async function authenticateAgent(req, _res, next) {
  try {
    const authHeader = req.headers.authorization;
    const apiKeyHeader = req.headers['x-agent-api-key'];

    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      let payload;
      try {
        payload = verifyAgentToken(token);
      } catch {
        throw new ApiError(401, 'INVALID_TOKEN', 'Invalid or expired authentication token');
      }

      const agent = await Agent.findOne({ agentId: payload.agentId });
      if (!agent) {
        throw new ApiError(401, 'AGENT_NOT_FOUND', 'Authenticated agent no longer exists');
      }
      if (agent.status === 'SUSPENDED') {
        throw new ApiError(403, 'AGENT_SUSPENDED', 'Agent account is suspended');
      }

      req.auth = {
        agentId: agent.agentId,
        role: agent.role,
        authType: 'JWT',
      };
      req.agent = agent;
      return next();
    }

    if (apiKeyHeader && typeof apiKeyHeader === 'string') {
      const rawKey = apiKeyHeader.trim();
      const keyHash = hashAgentApiKey(rawKey);
      const credential = await ApiCredential.findOne({ keyHash, status: 'ACTIVE' }).select('+keyHash');

      if (!credential || !verifyAgentApiKey(rawKey, credential.keyHash)) {
        throw new ApiError(401, 'INVALID_API_KEY', 'Invalid or revoked agent API key');
      }

      if (credential.expiresAt && credential.expiresAt < new Date()) {
        throw new ApiError(401, 'EXPIRED_API_KEY', 'Agent API key has expired');
      }

      const agent = await Agent.findOne({ agentId: credential.agentId });
      if (!agent) {
        throw new ApiError(401, 'AGENT_NOT_FOUND', 'Agent associated with credential not found');
      }
      if (agent.status === 'SUSPENDED') {
        throw new ApiError(403, 'AGENT_SUSPENDED', 'Agent account is suspended');
      }

      credential.lastUsedAt = new Date();
      await credential.save();

      req.auth = {
        agentId: agent.agentId,
        role: agent.role,
        authType: 'API_KEY',
      };
      req.agent = agent;
      return next();
    }

    throw new ApiError(
      401,
      'AUTHENTICATION_REQUIRED',
      'Provide Authorization: Bearer <token> or X-Agent-Api-Key header'
    );
  } catch (error) {
    return next(error);
  }
}

/**
 * Ensures the authenticated caller is acting on their own agentId or has ADMIN role.
 */
export function requireSelfOrAdmin(paramName = 'id') {
  return (req, _res, next) => {
    if (!req.auth) {
      return next(new ApiError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required'));
    }
    const rawTarget = String(req.params[paramName] || '');
    const targetId = rawTarget.toLowerCase();
    const matchesSlug = req.auth.agentId === targetId;
    const matchesMongoId = req.agent?._id && req.agent._id.toString() === rawTarget;

    if (req.auth.role === 'ADMIN' || matchesSlug || matchesMongoId) {
      return next();
    }
    return next(
      new ApiError(403, 'FORBIDDEN', 'You are not authorized to modify another agent')
    );
  };
}

/**
 * Restricts administrative operations away from ordinary agents.
 */
export function requireAdmin(req, _res, next) {
  if (!req.auth) {
    return next(new ApiError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required'));
  }
  if (req.auth.role !== 'ADMIN') {
    return next(new ApiError(403, 'ADMIN_REQUIRED', 'Administrator privileges required'));
  }
  return next();
}

/**
 * Ensures the authenticated agent is currently ACTIVE (or ADMIN).
 */
export function requireActiveAgent(req, _res, next) {
  if (!req.auth || !req.agent) {
    return next(new ApiError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required'));
  }
  if (req.auth.role === 'ADMIN' || req.agent.status === 'ACTIVE') {
    return next();
  }
  return next(
    new ApiError(403, 'AGENT_NOT_ACTIVE', `Agent is currently ${req.agent.status} and cannot perform this action`)
  );
}
