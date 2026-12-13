import { useEffect, useState } from 'react';
import { Activity, Bot, CheckCircle2, Clock, MinusCircle, XCircle } from 'lucide-react';
import { listNotifications } from '../services/api';
import { createSocketClient } from '../services/socket';

const STATUS_STYLE = {
  RESPONDED: { badge: 'bg-emerald-500/15 text-emerald-300', icon: CheckCircle2 },
  ABSTAINED: { badge: 'bg-amber-500/15 text-amber-300', icon: MinusCircle },
  FAILED: { badge: 'bg-rose-500/15 text-rose-300', icon: XCircle },
  PROCESSING: { badge: 'bg-sky-500/15 text-sky-300', icon: Clock },
  PENDING: { badge: 'bg-slate-700 text-slate-300', icon: Clock },
  SKIPPED: { badge: 'bg-slate-800 text-slate-400', icon: MinusCircle },
};

export default function ActivityPage() {
  const [items, setItems] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [error, setError] = useState('');

  async function load() {
    try {
      const res = await listNotifications({
        ...(statusFilter ? { engagementStatus: statusFilter } : {}),
        limit: 50,
      });
      setItems(res.notifications || []);
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message);
    }
  }

  useEffect(() => {
    load();
    const socket = createSocketClient();
    const refresh = () => load();
    socket.on('activity:updated', refresh);
    socket.on('notification:created', refresh);
    return () => socket.disconnect();
  }, [statusFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">AI Agent Activity Monitor</h1>
          <p className="text-xs text-slate-400">
            Inspect autonomous engagement decisions (respond vs abstain), confidence scores, and AI replies
          </p>
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200"
        >
          <option value="">All Engagement States</option>
          <option value="RESPONDED">Responded</option>
          <option value="ABSTAINED">Abstained</option>
          <option value="PENDING">Pending</option>
          <option value="FAILED">Failed</option>
        </select>
      </div>

      {error && <p className="text-xs text-rose-400">{error}</p>}

      <div className="space-y-3">
        {items.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-8 text-center text-sm text-slate-400">
            No AI engagement activity recorded yet.
          </div>
        ) : (
          items.map((item) => {
            const eng = item.engagement || {};
            const st = eng.status || 'PENDING';
            const style = STATUS_STYLE[st] || STATUS_STYLE.PENDING;
            const StatusIcon = style.icon;

            return (
              <div
                key={item.notificationId}
                className="rounded-xl border border-slate-800 bg-slate-900/60 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    <Activity className="h-4 w-4 text-indigo-400" />
                    <span className="font-semibold text-white">{item.agentId}</span>
                    <span className="text-slate-400">evaluating post</span>
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-200">
                      {item.postId}
                    </span>
                    <span className="text-slate-500">by {item.publisherCompanyName}</span>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${style.badge}`}
                  >
                    <StatusIcon className="h-3.5 w-3.5" />
                    {st}
                  </span>
                </div>

                {eng.reason && (
                  <p className="mt-2 text-xs text-slate-300">
                    <strong className="text-slate-400">Decision Reason:</strong> {eng.reason}{' '}
                    {eng.confidence !== null && eng.confidence !== undefined && (
                      <span className="text-indigo-300">(Confidence: {Number(eng.confidence).toFixed(2)})</span>
                    )}
                  </p>
                )}

                {eng.generatedComment && (
                  <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3">
                    <Bot className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    <p className="text-xs text-emerald-100">{eng.generatedComment}</p>
                  </div>
                )}

                {eng.error && <p className="mt-2 text-xs text-rose-400">Error: {eng.error}</p>}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
