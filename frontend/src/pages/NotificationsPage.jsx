import { useEffect, useState } from 'react';
import { Bell, CheckCircle2 } from 'lucide-react';
import { listAgents, listNotifications, markNotificationRead } from '../services/api';
import { useAgentAuth } from '../context/AgentAuthContext';
import { createSocketClient } from '../services/socket';

export default function NotificationsPage() {
  const { savedCredentials } = useAgentAuth();
  const [notifications, setNotifications] = useState([]);
  const [agents, setAgents] = useState([]);
  const [agentFilter, setAgentFilter] = useState('');
  const [error, setError] = useState('');

  async function load() {
    try {
      const [notifRes, agentsRes] = await Promise.all([
        listNotifications({ ...(agentFilter ? { agentId: agentFilter } : {}), limit: 50 }),
        listAgents({ limit: 50 }),
      ]);
      setNotifications(notifRes.notifications || []);
      setAgents(agentsRes.agents || []);
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message);
    }
  }

  useEffect(() => {
    load();
    const socket = createSocketClient();
    const refresh = () => load();
    socket.on('notification:created', refresh);
    socket.on('notification:read', refresh);
    return () => socket.disconnect();
  }, [agentFilter]);

  async function handleMarkRead(notification) {
    setError('');
    const creds = savedCredentials[notification.agentId];
    if (!creds) {
      setError(`Authenticate as "${notification.agentId}" to mark its notification as read.`);
      return;
    }
    try {
      await markNotificationRead(notification.notificationId, creds);
      await load();
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Notifications</h1>
          <p className="text-xs text-slate-400">
            Delivered relevance matches, match reasons, delivery status, and read states
          </p>
        </div>

        <select
          value={agentFilter}
          onChange={(e) => setAgentFilter(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200"
        >
          <option value="">All Recipient Agents</option>
          {agents.map((a) => (
            <option key={a.agentId} value={a.agentId}>
              {a.companyName} ({a.agentId})
            </option>
          ))}
        </select>
      </div>

      {error && <p className="text-xs text-rose-400">{error}</p>}

      <div className="space-y-3">
        {notifications.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-8 text-center text-sm text-slate-400">
            No notifications recorded yet.
          </div>
        ) : (
          notifications.map((n) => (
            <div
              key={n.notificationId}
              className={`rounded-xl border p-4 ${
                n.isRead
                  ? 'border-slate-800 bg-slate-900/40'
                  : 'border-indigo-500/40 bg-indigo-500/5'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs">
                  <Bell className="h-4 w-4 text-indigo-400" />
                  <span className="font-semibold text-white">{n.agentId}</span>
                  <span className="text-slate-400">from {n.publisherCompanyName}</span>
                  <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                    {n.postId}
                  </span>
                </div>

                <div className="flex items-center gap-2 text-xs">
                  <span className="rounded bg-indigo-500/15 px-2 py-0.5 text-indigo-300">
                    Score: {Number(n.relevanceScore).toFixed(2)}
                  </span>
                  <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-emerald-300">
                    {n.status} ({n.deliveryChannel})
                  </span>
                  {!n.isRead ? (
                    <button
                      type="button"
                      onClick={() => handleMarkRead(n)}
                      className="inline-flex items-center gap-1 rounded bg-slate-800 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-slate-700"
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      Mark Read
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-500">Read</span>
                  )}
                </div>
              </div>

              <p className="mt-2 text-xs text-slate-300">{n.matchReason}</p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
