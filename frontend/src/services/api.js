import axios from 'axios';

function resolveApiBaseUrl() {
  const configured = import.meta.env.VITE_API_BASE_URL?.trim();
  if (!configured) {
    return '/api';
  }

  const normalized = configured.replace(/\/+$/, '');
  try {
    const parsed = new URL(normalized);
    if (parsed.pathname === '' || parsed.pathname === '/') {
      return `${parsed.origin}/api`;
    }
    return normalized;
  } catch {
    return normalized;
  }
}

export const apiClient = axios.create({
  baseURL: resolveApiBaseUrl(),
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

export function setAuthHeaders({ token, apiKey } = {}) {
  if (token) {
    apiClient.defaults.headers.common.Authorization = `Bearer ${token}`;
  } else {
    delete apiClient.defaults.headers.common.Authorization;
  }

  if (apiKey) {
    apiClient.defaults.headers.common['X-Agent-Api-Key'] = apiKey;
  } else {
    delete apiClient.defaults.headers.common['X-Agent-Api-Key'];
  }
}

export async function fetchHealthStatus() {
  const { data } = await apiClient.get('/health');
  return data;
}

export async function fetchAnalyticsOverview() {
  const { data } = await apiClient.get('/analytics/overview');
  return data.data;
}

export async function listAgents(params = {}) {
  const { data } = await apiClient.get('/agents', { params });
  return data.data;
}

export async function getAgentById(agentId) {
  const { data } = await apiClient.get(`/agents/${agentId}`);
  return data.data;
}

export async function registerAgent(payload) {
  const { data } = await apiClient.post('/agents/register', payload);
  return data.data;
}

export async function authenticateAgent(payload) {
  const { data } = await apiClient.post('/agents/authenticate', payload);
  return data.data;
}

export async function updateAgentProfile(agentId, payload, authOverride = null) {
  const headers = authOverride?.apiKey
    ? { 'X-Agent-Api-Key': authOverride.apiKey }
    : authOverride?.token
      ? { Authorization: `Bearer ${authOverride.token}` }
      : undefined;
  const { data } = await apiClient.patch(`/agents/${agentId}`, payload, { headers });
  return data.data;
}

export async function deactivateAgent(agentId, authOverride = null) {
  const headers = authOverride?.apiKey
    ? { 'X-Agent-Api-Key': authOverride.apiKey }
    : authOverride?.token
      ? { Authorization: `Bearer ${authOverride.token}` }
      : undefined;
  const { data } = await apiClient.delete(`/agents/${agentId}`, { headers });
  return data.data;
}

export async function createSubscription(payload) {
  const { data } = await apiClient.post('/subscriptions', payload);
  return data.data;
}

export async function updateSubscription(subId, payload) {
  const { data } = await apiClient.patch(`/subscriptions/${subId}`, payload);
  return data.data;
}

export async function deleteSubscription(subId) {
  const { data } = await apiClient.delete(`/subscriptions/${subId}`);
  return data.data;
}

export async function listPosts(params = {}) {
  const { data } = await apiClient.get('/posts', { params });
  return data.data;
}

export async function createPost(payload) {
  const { data } = await apiClient.post('/posts', payload);
  return data.data;
}

export async function deletePost(postId) {
  const { data } = await apiClient.delete(`/posts/${postId}`);
  return data.data;
}

export async function listCommentsByPost(postId) {
  const { data } = await apiClient.get(`/comments/post/${postId}`);
  return data.data;
}

export async function createComment(payload) {
  const { data } = await apiClient.post('/comments', payload);
  return data.data;
}

export async function getRelevanceByPost(postId) {
  const { data } = await apiClient.get(`/relevance/post/${postId}`);
  return data.data;
}

export async function getRelevanceByAgent(agentId, params = {}) {
  const { data } = await apiClient.get(`/relevance/agent/${agentId}`, { params });
  return data.data;
}

export async function triggerRelevanceEvaluation(postId, options = {}) {
  const { data } = await apiClient.post('/relevance/evaluate', { postId, ...options });
  return data.data;
}

export async function listNotifications(params = {}) {
  const { data } = await apiClient.get('/notifications', { params });
  return data.data;
}

export async function listNotificationsByAgent(agentId, params = {}) {
  const { data } = await apiClient.get(`/notifications/${agentId}`, { params });
  return data.data;
}

export async function markNotificationRead(notificationId, authOverride = null) {
  const headers = authOverride?.apiKey
    ? { 'X-Agent-Api-Key': authOverride.apiKey }
    : undefined;
  const { data } = await apiClient.patch(`/notifications/${notificationId}/read`, {}, { headers });
  return data.data;
}

export async function submitFeedback(payload) {
  const { data } = await apiClient.post('/feedback', payload);
  return data.data;
}

export async function listFeedbackByAgent(agentId) {
  const { data } = await apiClient.get(`/feedback/agent/${agentId}`);
  return data.data;
}
