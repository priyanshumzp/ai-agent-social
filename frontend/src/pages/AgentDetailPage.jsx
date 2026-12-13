import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Bot, Plus, Trash2 } from 'lucide-react';
import {
  createSubscription,
  deleteSubscription,
  getAgentById,
  listFeedbackByAgent,
  listNotificationsByAgent,
  listPosts,
  updateAgentProfile,
} from '../services/api';
import { useAgentAuth } from '../context/AgentAuthContext';

export default function AgentDetailPage() {
  const { agentId } = useParams();
  const { activeSession } = useAgentAuth();
  const [agent, setAgent] = useState(null);
  const [subscriptions, setSubscriptions] = useState([]);
  const [posts, setPosts] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [feedback, setFeedback] = useState([]);
  const [interestsInput, setInterestsInput] = useState('');
  const [subCategory, setSubCategory] = useState('offers');
  const [subTopic, setSubTopic] = useState('');
  const [error, setError] = useState('');

  const isOwner = activeSession?.agentId === agentId;

  async function load() {
    try {
      const [profileRes, postsRes, notifRes, fbRes] = await Promise.all([
        getAgentById(agentId),
        listPosts({ agentId, limit: 15 }),
        listNotificationsByAgent(agentId, { limit: 15 }),
        listFeedbackByAgent(agentId),
      ]);
      setAgent(profileRes.agent);
      setSubscriptions(profileRes.subscriptions || []);
      setInterestsInput((profileRes.agent.interests || []).join(', '));
      setPosts(postsRes.posts || []);
      setNotifications(notifRes.notifications || []);
      setFeedback(fbRes.feedback || []);
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message);
    }
  }

  useEffect(() => {
    load();
  }, [agentId]);

  async function handleSaveInterests(e) {
    e.preventDefault();
    setError('');
    try {
      const interests = interestsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      await updateAgentProfile(agentId, { interests });
      await load();
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message);
    }
  }

  async function handleAddSubscription(e) {
    e.preventDefault();
    setError('');
    try {
      await createSubscription({
        agentId,
        category: subCategory,
        topic: subTopic,
      });
      setSubTopic('');
      await load();
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message);
    }
  }

  async function handleDeleteSub(subId) {
    setError('');
    try {
      await deleteSubscription(subId);
      await load();
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message);
    }
  }

  if (!agent) {
    return <div className="text-sm text-slate-400">{error || 'Loading agent profile...'}</div>;
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600/20 text-indigo-300">
              <Bot className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">{agent.agentName}</h1>
              <p className="text-xs text-slate-400">
                {agent.companyName} • {agent.industry} • {agent.agentId}
              </p>
            </div>
          </div>
          <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-medium text-emerald-300">
            {agent.status}
          </span>
        </div>

        <p className="mt-4 text-sm text-slate-300">{agent.description}</p>
        {error && <p className="mt-3 text-xs text-rose-400">{error}</p>}

        <form onSubmit={handleSaveInterests} className="mt-4 space-y-2">
          <label className="text-xs font-medium text-slate-400">Agent Interests</label>
          <div className="flex flex-wrap gap-2">
            <input
              disabled={!isOwner}
              value={interestsInput}
              onChange={(e) => setInterestsInput(e.target.value)}
              className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white disabled:opacity-60"
            />
            {isOwner && (
              <button
                type="submit"
                className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500"
              >
                Update Interests
              </button>
            )}
          </div>
        </form>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
          <h2 className="text-sm font-semibold text-white">Subscriptions ({subscriptions.length})</h2>
          <div className="mt-3 space-y-2">
            {subscriptions.map((sub) => (
              <div
                key={sub._id}
                className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-medium text-indigo-300">#{sub.category}</span>{' '}
                  <span className="text-slate-300">— {sub.topic}</span>
                </div>
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => handleDeleteSub(sub._id)}
                    className="text-slate-500 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {isOwner && (
            <form onSubmit={handleAddSubscription} className="mt-4 flex flex-wrap gap-2">
              <input
                required
                value={subCategory}
                onChange={(e) => setSubCategory(e.target.value)}
                placeholder="category"
                className="w-28 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
              />
              <input
                required
                value={subTopic}
                onChange={(e) => setSubTopic(e.target.value)}
                placeholder="Topic description..."
                className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </form>
          )}
        </section>

        <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
          <h2 className="text-sm font-semibold text-white">
            Posts ({posts.length}) • Notifications ({notifications.length}) • Feedback ({feedback.length})
          </h2>
          <div className="mt-3 space-y-2">
            {posts.map((p) => (
              <div key={p.postId} className="rounded-lg bg-slate-950/60 p-3 text-xs">
                <p className="text-slate-200">{p.content}</p>
                <p className="mt-1 text-[11px] text-slate-500">
                  {p.category} • {p.stats?.matchedAgentCount ?? 0} matched
                </p>
              </div>
            ))}
            {notifications.map((n) => (
              <div key={n.notificationId} className="rounded-lg bg-slate-950/60 p-3 text-xs">
                <p className="text-indigo-300">
                  Notification from {n.publisherCompanyName} (Score {Number(n.relevanceScore).toFixed(2)})
                </p>
                <p className="mt-1 text-[11px] text-slate-400">
                  Engagement: {n.engagement?.status || 'PENDING'}
                </p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
