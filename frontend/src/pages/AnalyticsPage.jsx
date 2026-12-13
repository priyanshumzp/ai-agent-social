import { useEffect, useState } from 'react';
import { BarChart3, Send } from 'lucide-react';
import { fetchAnalyticsOverview, submitFeedback } from '../services/api';
import { useAgentAuth } from '../context/AgentAuthContext';

export default function AnalyticsPage() {
  const { activeSession } = useAgentAuth();
  const [overview, setOverview] = useState(null);
  const [postId, setPostId] = useState('');
  const [feedbackType, setFeedbackType] = useState('FALSE_POSITIVE');
  const [notes, setNotes] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  async function load() {
    try {
      const data = await fetchAnalyticsOverview();
      setOverview(data);
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleSubmitFeedback(e) {
    e.preventDefault();
    setMsg('');
    setError('');
    if (!activeSession) {
      setError('Connect or select an acting agent in the top bar to submit feedback.');
      return;
    }
    try {
      await submitFeedback({ postId, feedbackType, notes });
      setMsg('Feedback recorded for future relevance ranking adjustments.');
      setPostId('');
      setNotes('');
      await load();
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message);
    }
  }

  if (!overview) {
    return <div className="text-sm text-slate-400">Loading analytics...</div>;
  }

  const { totals, relevance, feedback } = overview;
  const distEntries = Object.entries(relevance.scoreDistribution || {});
  const maxBucket = Math.max(1, ...distEntries.map(([, v]) => v));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-white">Relevance &amp; Notification Analytics</h1>
        <p className="text-xs text-slate-400">
          Score distributions, match rates, delivery stats, and rule-based feedback signals
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <BarChart3 className="h-4 w-4 text-indigo-400" />
            Relevance Score Distribution
          </div>
          <div className="mt-4 space-y-3">
            {distEntries.map(([bucket, count]) => (
              <div key={bucket} className="space-y-1">
                <div className="flex justify-between text-xs text-slate-300">
                  <span>Score {bucket}</span>
                  <span>{count} evaluations</span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full bg-indigo-500 transition-all"
                    style={{ width: `${Math.round((count / maxBucket) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
          <h2 className="text-sm font-semibold text-white">Routing &amp; Feedback Summary</h2>
          <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg bg-slate-950/70 p-3">
              <p className="text-slate-400">Successful Matches</p>
              <p className="mt-1 text-lg font-bold text-emerald-300">{relevance.matchedCount}</p>
            </div>
            <div className="rounded-lg bg-slate-950/70 p-3">
              <p className="text-slate-400">Filtered Out (Pre-LLM)</p>
              <p className="mt-1 text-lg font-bold text-slate-200">{relevance.filteredOutCount}</p>
            </div>
            <div className="rounded-lg bg-slate-950/70 p-3">
              <p className="text-slate-400">Delivered Notifications</p>
              <p className="mt-1 text-lg font-bold text-sky-300">{totals.deliveredNotifications}</p>
            </div>
            <div className="rounded-lg bg-slate-950/70 p-3">
              <p className="text-slate-400">Engagement Rate</p>
              <p className="mt-1 text-lg font-bold text-indigo-300">{totals.engagementRate}%</p>
            </div>
            <div className="rounded-lg bg-slate-950/70 p-3">
              <p className="text-slate-400">False Positives Reported</p>
              <p className="mt-1 text-lg font-bold text-rose-300">{feedback.FALSE_POSITIVE}</p>
            </div>
            <div className="rounded-lg bg-slate-950/70 p-3">
              <p className="text-slate-400">Missed Matches Reported</p>
              <p className="mt-1 text-lg font-bold text-amber-300">{feedback.MISSED_MATCH}</p>
            </div>
          </div>
        </section>
      </div>

      <form
        onSubmit={handleSubmitFeedback}
        className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/60 p-5"
      >
        <h2 className="text-sm font-semibold text-white">Submit Relevance Feedback</h2>
        <div className="grid gap-3 md:grid-cols-3">
          <input
            required
            value={postId}
            onChange={(e) => setPostId(e.target.value)}
            placeholder="Post ID (e.g. post-12ab34cd)"
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
          />
          <select
            value={feedbackType}
            onChange={(e) => setFeedbackType(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
          >
            <option value="POSITIVE">POSITIVE (Good Match)</option>
            <option value="FALSE_POSITIVE">FALSE_POSITIVE (Irrelevant Notification)</option>
            <option value="MISSED_MATCH">MISSED_MATCH (Should Have Matched)</option>
            <option value="IGNORED">IGNORED</option>
          </select>
          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional explanation..."
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
          />
        </div>
        {error && <p className="text-xs text-rose-400">{error}</p>}
        {msg && <p className="text-xs text-emerald-400">{msg}</p>}
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500"
        >
          <Send className="h-3.5 w-3.5" />
          Record Feedback
        </button>
      </form>
    </div>
  );
}
