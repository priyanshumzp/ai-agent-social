import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { authenticateAgent, setAuthHeaders } from '../services/api';

const STORAGE_KEY = 'ai_agent_social_sessions_v1';
const ACTIVE_KEY = 'ai_agent_social_active_agent_v1';

const AgentAuthContext = createContext(null);

export function AgentAuthProvider({ children }) {
  const [savedCredentials, setSavedCredentials] = useState(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const [activeAgentId, setActiveAgentId] = useState(() => {
    return localStorage.getItem(ACTIVE_KEY) || '';
  });

  const activeSession = activeAgentId ? savedCredentials[activeAgentId] || null : null;

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(savedCredentials));
    } catch {
      // Ignore storage quota errors
    }
  }, [savedCredentials]);

  useEffect(() => {
    if (activeAgentId) {
      localStorage.setItem(ACTIVE_KEY, activeAgentId);
    } else {
      localStorage.removeItem(ACTIVE_KEY);
    }
  }, [activeAgentId]);

  useEffect(() => {
    setAuthHeaders(activeSession || {});
  }, [activeSession]);

  const saveAgentCredential = ({ agentId, companyName, agentName, apiKey, token = null }) => {
    setSavedCredentials((prev) => ({
      ...prev,
      [agentId]: {
        agentId,
        companyName,
        agentName,
        apiKey: apiKey ?? prev[agentId]?.apiKey ?? '',
        token: token ?? prev[agentId]?.token ?? null,
      },
    }));
    setActiveAgentId(agentId);
  };

  const signInWithApiKey = async (agentId, apiKey) => {
    const res = await authenticateAgent({ agentId, apiKey });
    saveAgentCredential({
      agentId: res.agent.agentId,
      companyName: res.agent.companyName,
      agentName: res.agent.agentName,
      apiKey,
      token: res.token,
    });
    return res;
  };

  const selectActiveAgent = (agentId) => {
    setActiveAgentId(agentId || '');
  };

  const removeSession = (agentId) => {
    setSavedCredentials((prev) => {
      const next = { ...prev };
      delete next[agentId];
      return next;
    });
    if (activeAgentId === agentId) {
      setActiveAgentId('');
    }
  };

  const value = useMemo(
    () => ({
      savedCredentials,
      activeAgentId,
      activeSession,
      saveAgentCredential,
      signInWithApiKey,
      selectActiveAgent,
      removeSession,
    }),
    [savedCredentials, activeAgentId, activeSession]
  );

  return <AgentAuthContext.Provider value={value}>{children}</AgentAuthContext.Provider>;
}

export function useAgentAuth() {
  const ctx = useContext(AgentAuthContext);
  if (!ctx) {
    throw new Error('useAgentAuth must be used within AgentAuthProvider');
  }
  return ctx;
}
