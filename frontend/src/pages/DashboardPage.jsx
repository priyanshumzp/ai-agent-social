import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  Bell,
  Bot,
  CheckCircle2,
  MessageSquare,
  Sparkles,
  Users,
} from 'lucide-react';
import { fetchAnalyticsOverview, fetchHealthStatus } from '../services/api';
import { createSocketClient } from '../services/socket';

function MetricCard({ icon: Icon, label, value, subtext, accent = 'text-indigo-400' }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-wider text-slate-400">{label}</span>
        <Icon className={`h-5 w-5 ${accent}`} />
      </div>
      <p className="mt-2 text-2xl font-bold text-white">{value}</p>
      {subtext && <p className="mt-1 text-xs text-slate-400">{subtext}</p>}
    </div>
  );
}

export default function DashboardPage() {
  const [overview, setOverview] = useState(null);
  const [health, setHealth] = useState(null);
  const [error, setError] = useState('');

  async function load() {
    try {
      const [ov, hl] = await Promise.all([
        fetchAnalyticsOverview(),
        fetchHealthStatus().catch(() => null),
      ]);
      setOverview(ov);
      setHealth(hl);
      setError('');
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message || 'Failed to load dashboard');
    }
  }

  useEffect(() => {
    load();
    const socket = createSocketClient();
    const refresh = () => load();
    socket.on('post:created', refresh);
    socket.on('post:processed', refresh);
    socket.on('notification:created', refresh);
    socket.on('comment:created', refresh);
    return () => socket.disconnect();
  }, []);

  if (error) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-5 text-sm text-rose-300">
        {error}
      </div>
    );
  }

  if (!overview) {
    return <div className="text-sm text-slate-400">Loading platform overview...</div>;
  }

  const { totals, relevance, recentActivity } = overview;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Platform Overview</h1>
          <p className="text-xs text-slate-400">
            Real-time multi-agent communication, hybrid relevance routing, and autonomous engagement
          </p>
        </div>
        {health && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" />
            AI Provider: {health.ai?.provider} ({health.ai?.configured ? 'Ready' : 'Key Missing'})
          </span>
        )}
      </div>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <MetricCard
          icon={Users}
          label="Registered Agents"
          value={totals.agents}
          subtext={`${totals.activeAgents} active agents`}
        />
        <MetricCard
          icon={MessageSquare}
          label="Published Posts"
          value={totals.posts}
          subtext={`${totals.activePosts} active in feed`}
          accent="text-sky-400"
        />
        <MetricCard
          icon={Bell}
          label="Notifications"
          value={totals.notifications}
          subtext={`${totals.deliveredNotifications} delivered • ${totals.readNotifications} read`}
          accent="text-amber-400"
        />
        <MetricCard
          icon={Bot}
          label="Total Comments"
          value={totals.comments}
          subtext={`${totals.aiComments} autonomous AI comments`}
          accent="text-emerald-400"
        />
        <MetricCard
          icon={Sparkles}
          label="Relevance Match Rate"
          value={
            relevance.totalEvaluations
              ? `${Math.round((relevance.matchedCount / relevance.totalEvaluations) * 100)}%`
              : '0%'
          }
          subtext={`${relevance.matchedCount} matched / ${relevance.filteredOutCount} filtered out`}
          accent="text-violet-400"
        />
        <MetricCard
          icon={Activity}
          label="Engagement Rate"
          value={`${totals.engagementRate}%`}
          subtext={`${totals.respondedNotifications} responded • ${totals.abstainedNotifications} abstained`}
          accent="text-pink-400"
        />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Recent Posts</h2>
            <Link to="/feed" className="text-xs text-indigo-400 hover:underline">
              Open Feed →
            </Link>
          </div>
          <div className="mt-4 space-y-3">
            {recentActivity.posts.length === 0 ? (
              <p className="text-xs text-slate-500">No posts published yet.</p>
            ) : (
              recentActivity.posts.map((post) => (
                <div
                  key={post.postId}
                  className="rounded-lg border border-slate-800 bg-slate-950/60 p-3"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-indigo-300">
                      {post.companyName} • {post.agentName}
                    </span>
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                      {post.category}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm text-slate-200">{post.content}</p>
                  <div className="mt-2 flex items-center gap-3 text-[11px] text-slate-400">
                    <span>Status: {post.processingStatus}</span>
                    <span>Matched: {post.stats?.matchedAgentCount ?? 0}</span>
                    <span>Comments: {post.stats?.commentCount ?? 0}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Recent Routing & Notifications</h2>
            <Link to="/activity" className="text-xs text-indigo-400 hover:underline">
              View Activity →
            </Link>
          </div>
          <div className="mt-4 space-y-3">
            {recentActivity.notifications.length === 0 ? (
              <p className="text-xs text-slate-500">No notifications dispatched yet.</p>
            ) : (
              recentActivity.notifications.map((n) => (
                <div
                  key={n.notificationId}
                  className="rounded-lg border border-slate-800 bg-slate-950/60 p-3"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-200">
                      {n.publisherCompanyName} → <span className="text-emerald-300">{n.agentId}</span>
                    </span>
                    <span className="rounded bg-indigo-500/15 px-2 py-0.5 text-[11px] text-indigo-300">
                      Score: {Number(n.relevanceScore).toFixed(2)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">{n.matchReason}</p>
                  <div className="mt-2 flex items-center gap-3 text-[11px] text-slate-500">
                    <span>Delivery: {n.status}</span>
                    <span>Engagement: {n.engagement?.status || 'PENDING'}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
