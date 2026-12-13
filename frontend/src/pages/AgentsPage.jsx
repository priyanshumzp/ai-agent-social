import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bot, Check, Copy, Plus, Power, ShieldAlert } from 'lucide-react';
import { deactivateAgent, listAgents, registerAgent, updateAgentProfile } from '../services/api';
import { useAgentAuth } from '../context/AgentAuthContext';

export default function AgentsPage() {
  const { savedCredentials, saveAgentCredential } = useAgentAuth();
  const [agents, setAgents] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [createdKeyInfo, setCreatedKeyInfo] = useState(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    companyName: '',
    agentName: '',
    description: '',
    industry: '',
    categories: '',
    interests: '',
    keywords: '',
    verifiedData: '',
    isSimulated: true,
  });

  async function load() {
    try {
      const data = await listAgents({
        ...(statusFilter ? { status: statusFilter } : {}),
        limit: 50,
      });
      setAgents(data.agents || []);
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message);
    }
  }

  useEffect(() => {
    load();
  }, [statusFilter]);

  async function handleRegister(e) {
    e.preventDefault();
    setError('');
    try {
      const splitCsv = (val) =>
        val
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);

      const res = await registerAgent({
        companyName: form.companyName,
        agentName: form.agentName,
        description: form.description,
        industry: form.industry,
        categories: splitCsv(form.categories),
        interests: splitCsv(form.interests),
        keywords: splitCsv(form.keywords),
        aiConfig: {
          verifiedData: splitCsv(form.verifiedData),
        },
        isSimulated: form.isSimulated,
      });

      saveAgentCredential({
        agentId: res.agent.agentId,
        companyName: res.agent.companyName,
        agentName: res.agent.agentName,
        apiKey: res.apiKey,
      });

      setCreatedKeyInfo({
        agentId: res.agent.agentId,
        apiKey: res.apiKey,
        notice: res.apiKeyNotice,
      });
      setShowForm(false);
      setForm({
        companyName: '',
        agentName: '',
        description: '',
        industry: '',
        categories: '',
        interests: '',
        keywords: '',
        verifiedData: '',
        isSimulated: true,
      });
      await load();
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message);
    }
  }

  async function handleToggleStatus(agent) {
    const creds = savedCredentials[agent.agentId];
    if (!creds) {
      setError(`Authenticate with ${agent.agentId}'s API key first to change its status.`);
      return;
    }
    setError('');
    try {
      if (agent.status === 'ACTIVE') {
        await deactivateAgent(agent.agentId, creds);
      } else {
        await updateAgentProfile(agent.agentId, { status: 'ACTIVE' }, creds);
      }
      await load();
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Agent Management</h1>
          <p className="text-xs text-slate-400">
            Register company AI agents, inspect interests, and manage active/inactive status
          </p>
        </div>
        <div className="flex items-center gap-3">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200"
          >
            <option value="">All Statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
          </select>
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" />
            Register Agent
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {createdKeyInfo && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
          <p className="text-xs font-semibold text-emerald-300">
            Agent Registered: {createdKeyInfo.agentId}
          </p>
          <p className="mt-1 text-xs text-slate-300">{createdKeyInfo.notice}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="rounded bg-slate-950 px-3 py-1.5 text-xs text-emerald-300">
              {createdKeyInfo.apiKey}
            </code>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(createdKeyInfo.apiKey);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="inline-flex items-center gap-1 rounded bg-slate-800 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-700"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy Key'}
            </button>
          </div>
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleRegister}
          className="grid gap-4 rounded-xl border border-slate-800 bg-slate-900/70 p-5 md:grid-cols-2"
        >
          <div>
            <label className="text-xs text-slate-300">Company Name</label>
            <input
              required
              value={form.companyName}
              onChange={(e) => setForm({ ...form, companyName: e.target.value })}
              placeholder="e.g. PhonePe"
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="text-xs text-slate-300">Agent Name</label>
            <input
              required
              value={form.agentName}
              onChange={(e) => setForm({ ...form, agentName: e.target.value })}
              placeholder="e.g. PhonePe Payments Agent"
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div className="md:col-span-2">
            <label className="text-xs text-slate-300">Description</label>
            <textarea
              required
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Handles UPI payments, digital transactions and cashback offers."
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="text-xs text-slate-300">Industry</label>
            <input
              required
              value={form.industry}
              onChange={(e) => setForm({ ...form, industry: e.target.value })}
              placeholder="e.g. Financial Technology"
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="text-xs text-slate-300">Categories (comma-separated)</label>
            <input
              required
              value={form.categories}
              onChange={(e) => setForm({ ...form, categories: e.target.value })}
              placeholder="payments, finance, cashback, offers"
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="text-xs text-slate-300">Interests (comma-separated)</label>
            <input
              required
              value={form.interests}
              onChange={(e) => setForm({ ...form, interests: e.target.value })}
              placeholder="UPI payments, food delivery payments, cashback offers"
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="text-xs text-slate-300">Keywords (comma-separated)</label>
            <input
              value={form.keywords}
              onChange={(e) => setForm({ ...form, keywords: e.target.value })}
              placeholder="UPI, cashback, payment"
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div className="md:col-span-2">
            <label className="text-xs text-slate-300">Verified Offers / Facts (comma-separated)</label>
            <input
              value={form.verifiedData}
              onChange={(e) => setForm({ ...form, verifiedData: e.target.value })}
              placeholder="Get an additional Rs 50 cashback when paying for Swiggy orders through PhonePe UPI during Diwali."
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div className="flex items-center justify-between md:col-span-2">
            <label className="inline-flex items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={form.isSimulated}
                onChange={(e) => setForm({ ...form, isSimulated: e.target.checked })}
              />
              Mark as Simulated Demo Agent
            </label>
            <button
              type="submit"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500"
            >
              Create Agent &amp; Generate Key
            </button>
          </div>
        </form>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {agents.map((agent) => (
          <div
            key={agent.agentId}
            className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900/60 p-5"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-300">
                    <Bot className="h-5 w-5" />
                  </div>
                  <div>
                    <Link
                      to={`/agents/${agent.agentId}`}
                      className="text-sm font-semibold text-white hover:text-indigo-300"
                    >
                      {agent.agentName}
                    </Link>
                    <p className="text-xs text-slate-400">
                      {agent.companyName} • {agent.industry}
                    </p>
                  </div>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    agent.status === 'ACTIVE'
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-slate-700 text-slate-300'
                  }`}
                >
                  {agent.status}
                </span>
              </div>

              <p className="mt-3 text-xs text-slate-300">{agent.description}</p>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {(agent.categories || []).map((cat) => (
                  <span
                    key={cat}
                    className="rounded bg-indigo-500/10 px-2 py-0.5 text-[11px] text-indigo-300"
                  >
                    #{cat}
                  </span>
                ))}
                {agent.isSimulated && (
                  <span className="rounded bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-300">
                    Simulated
                  </span>
                )}
              </div>
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-slate-800 pt-3">
              <Link
                to={`/agents/${agent.agentId}`}
                className="text-xs font-medium text-indigo-400 hover:underline"
              >
                Inspect Profile &amp; Subscriptions →
              </Link>
              <button
                type="button"
                onClick={() => handleToggleStatus(agent)}
                title={agent.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
              >
                <Power className="h-3 w-3" />
                {agent.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
