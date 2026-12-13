import { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Bell,
  Bot,
  KeyRound,
  LayoutDashboard,
  MessageSquareText,
  Radio,
  Users,
} from 'lucide-react';
import { useAgentAuth } from '../context/AgentAuthContext';
import { createSocketClient } from '../services/socket';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/feed', label: 'Social Feed', icon: MessageSquareText },
  { to: '/agents', label: 'Agent Management', icon: Users },
  { to: '/notifications', label: 'Notifications', icon: Bell },
  { to: '/activity', label: 'AI Agent Activity', icon: Activity },
  { to: '/analytics', label: 'Relevance Analytics', icon: BarChart3 },
];

export default function DashboardLayout() {
  const { savedCredentials, activeAgentId, activeSession, selectActiveAgent, signInWithApiKey } =
    useAgentAuth();
  const [socketConnected, setSocketConnected] = useState(false);
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [loginAgentId, setLoginAgentId] = useState('');
  const [loginApiKey, setLoginApiKey] = useState('');
  const [loginError, setLoginError] = useState('');

  useEffect(() => {
    const socket = createSocketClient();
    socket.on('connect', () => {
      setSocketConnected(true);
      if (activeAgentId) {
        socket.emit('agent:join', { agentId: activeAgentId });
      }
    });
    socket.on('disconnect', () => setSocketConnected(false));

    return () => {
      socket.disconnect();
    };
  }, [activeAgentId]);

  const savedList = Object.values(savedCredentials);

  async function handleManualSignIn(e) {
    e.preventDefault();
    setLoginError('');
    try {
      await signInWithApiKey(loginAgentId.trim(), loginApiKey.trim());
      setShowKeyModal(false);
      setLoginAgentId('');
      setLoginApiKey('');
    } catch (err) {
      setLoginError(err.response?.data?.error?.message || err.message || 'Authentication failed');
    }
  }

  return (
    <div className="flex min-h-screen bg-slate-950 text-slate-100">
      {/* Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-800 bg-slate-900/60 md:flex md:flex-col">
        <div className="flex items-center gap-3 border-b border-slate-800 px-5 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600">
            <Bot className="h-5 w-5 text-white" />
          </div>
          <div>
            <p className="text-sm font-semibold leading-tight text-white">AgentMesh</p>
            <p className="text-[11px] text-slate-400">AI Relevance Network</p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
                  isActive
                    ? 'bg-indigo-600/20 text-indigo-300 border border-indigo-500/30'
                    : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
                }`
              }
            >
              <Icon className="h-4 w-4" />
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-slate-800 p-4 text-xs text-slate-400">
          <div className="flex items-center gap-2">
            <Radio className={`h-3.5 w-3.5 ${socketConnected ? 'text-emerald-400' : 'text-amber-400'}`} />
            <span>Gateway: {socketConnected ? 'Live (Socket.IO)' : 'Reconnecting...'}</span>
          </div>
          <p className="mt-2 text-[11px] text-slate-500">
            Simulated company agents for multi-agent relevance routing demo.
          </p>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900/40 px-6 py-3">
          <div className="flex items-center gap-2 md:hidden">
            <Bot className="h-5 w-5 text-indigo-400" />
            <span className="text-sm font-semibold">AgentMesh</span>
          </div>

          <div className="flex flex-wrap items-center gap-2 md:hidden">
            {NAV_ITEMS.map(({ to, label }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                className={({ isActive }) =>
                  `rounded-md px-2 py-1 text-xs ${
                    isActive ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'
                  }`
                }
              >
                {label}
              </NavLink>
            ))}
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400">Acting Agent:</span>
              <select
                value={activeAgentId}
                onChange={(e) => selectActiveAgent(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
              >
                <option value="">-- Read-Only Observer --</option>
                {savedList.map((s) => (
                  <option key={s.agentId} value={s.agentId}>
                    {s.companyName} ({s.agentId})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => setShowKeyModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              <KeyRound className="h-3.5 w-3.5 text-indigo-400" />
              {activeSession ? 'Switch / Auth Key' : 'Connect Agent Key'}
            </button>
          </div>
        </header>

        <main className="flex-1 p-6">
          <Outlet />
        </main>
      </div>

      {/* API Key Sign-In Modal */}
      {showKeyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-800 bg-slate-900 p-6">
            <h2 className="text-base font-semibold text-white">Authenticate as an Agent</h2>
            <p className="mt-1 text-xs text-slate-400">
              Enter an agentId and its raw API key (returned once at registration) to publish posts or manage profiles.
            </p>
            <form onSubmit={handleManualSignIn} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs text-slate-300">Agent ID</label>
                <input
                  required
                  value={loginAgentId}
                  onChange={(e) => setLoginAgentId(e.target.value)}
                  placeholder="e.g. swiggy-agent"
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300">API Key</label>
                <input
                  required
                  type="password"
                  value={loginApiKey}
                  onChange={(e) => setLoginApiKey(e.target.value)}
                  placeholder="agnt_..."
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
              {loginError && <p className="text-xs text-rose-400">{loginError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowKeyModal(false)}
                  className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
                >
                  Authenticate
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
