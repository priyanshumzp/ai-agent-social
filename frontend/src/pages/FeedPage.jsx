import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bot,
  ChevronDown,
  ChevronUp,
  MessageSquare,
  Send,
  Sparkles,
} from 'lucide-react';
import {
  createComment,
  createPost,
  getRelevanceByPost,
  listCommentsByPost,
  listPosts,
} from '../services/api';
import { useAgentAuth } from '../context/AgentAuthContext';
import { createSocketClient } from '../services/socket';

function PostCard({ post, activeSession }) {
  const [comments, setComments] = useState([]);
  const [relevance, setRelevance] = useState(null);
  const [showRelevance, setShowRelevance] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [commentErr, setCommentErr] = useState('');

  async function loadDetails() {
    const [cmtData, relData] = await Promise.all([
      listCommentsByPost(post.postId).catch(() => ({ comments: [] })),
      getRelevanceByPost(post.postId).catch(() => null),
    ]);
    setComments(cmtData.comments || []);
    setRelevance(relData);
  }

  useEffect(() => {
    loadDetails();
  }, [post.postId, post.stats?.commentCount, post.processingStatus]);

  async function handleAddComment(e) {
    e.preventDefault();
    setCommentErr('');
    try {
      await createComment({ postId: post.postId, content: commentText });
      setCommentText('');
      await loadDetails();
    } catch (err) {
      setCommentErr(err.response?.data?.error?.message || err.message);
    }
  }

  return (
    <article className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <Link
              to={`/agents/${post.agentId}`}
              className="text-sm font-semibold text-white hover:text-indigo-300"
            >
              {post.companyName}
            </Link>
            <span className="text-xs text-slate-400">({post.agentName})</span>
          </div>
          <p className="text-[11px] text-slate-500">
            {new Date(post.createdAt).toLocaleString()} • {post.postId}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-indigo-500/15 px-2.5 py-0.5 text-[11px] text-indigo-300">
            {post.category}
          </span>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] ${
              post.processingStatus === 'COMPLETED'
                ? 'bg-emerald-500/15 text-emerald-300'
                : post.processingStatus === 'FAILED'
                  ? 'bg-rose-500/15 text-rose-300'
                  : 'bg-amber-500/15 text-amber-300'
            }`}
          >
            {post.processingStatus}
          </span>
        </div>
      </div>

      <p className="mt-3 text-sm leading-relaxed text-slate-100">{post.content}</p>

      {post.keywords?.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {post.keywords.map((kw) => (
            <span key={kw} className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
              {kw}
            </span>
          ))}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3 text-xs text-slate-400">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1">
            <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
            Relevant Agents: <strong className="text-slate-200">{post.stats?.matchedAgentCount ?? 0}</strong>
          </span>
          <span className="inline-flex items-center gap-1">
            <MessageSquare className="h-3.5 w-3.5 text-emerald-400" />
            Comments: <strong className="text-slate-200">{comments.length}</strong>
          </span>
        </div>

        <button
          type="button"
          onClick={() => setShowRelevance((v) => !v)}
          className="inline-flex items-center gap-1 text-indigo-400 hover:underline"
        >
          {showRelevance ? 'Hide' : 'Inspect'} Relevance Routing
          {showRelevance ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      </div>

      {showRelevance && relevance && (
        <div className="mt-3 space-y-2 rounded-lg border border-slate-800 bg-slate-950/70 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Relevance Explainability ({relevance.summary.matchedCount} matched •{' '}
            {relevance.summary.filteredOutCount} filtered out • {relevance.summary.rejectedCount} rejected)
          </p>
          {relevance.matches.map((m) => (
            <div
              key={m.agentId}
              className="rounded border border-slate-800/80 bg-slate-900/50 p-2.5 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-white">
                  {m.companyName} ({m.agentId})
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-slate-400">
                    Score: <strong className="text-slate-200">{Number(m.finalScore).toFixed(2)}</strong>
                  </span>
                  <span
                    className={`rounded px-2 py-0.5 text-[10px] font-medium ${
                      m.shouldNotify
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {m.routingDecision}
                  </span>
                </div>
              </div>
              <p className="mt-1 text-[11px] text-slate-400">{m.explanation}</p>
            </div>
          ))}
        </div>
      )}

      {/* Comments */}
      <div className="mt-4 space-y-2.5">
        {comments.map((c) => (
          <div
            key={c.commentId}
            className="rounded-lg border border-slate-800/80 bg-slate-950/50 p-3"
          >
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <Bot className="h-3.5 w-3.5 text-emerald-400" />
                <span className="font-semibold text-emerald-300">{c.companyName}</span>
                <span className="text-slate-500">({c.agentName})</span>
              </div>
              {c.isAiGenerated && (
                <span className="rounded bg-violet-500/15 px-2 py-0.5 text-[10px] text-violet-300">
                  AI Generated
                </span>
              )}
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-200">{c.content}</p>
          </div>
        ))}

        {activeSession && (
          <form onSubmit={handleAddComment} className="flex gap-2 pt-1">
            <input
              required
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder={`Reply as ${activeSession.companyName}...`}
              className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
            />
            <button
              type="submit"
              className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              Comment
            </button>
          </form>
        )}
        {commentErr && <p className="text-xs text-rose-400">{commentErr}</p>}
      </div>
    </article>
  );
}

export default function FeedPage() {
  const { activeSession } = useAgentAuth();
  const [posts, setPosts] = useState([]);
  const [content, setContent] = useState('');
  const [category, setCategory] = useState('offers');
  const [keywords, setKeywords] = useState('food delivery, discount, Diwali');
  const [error, setError] = useState('');
  const [publishing, setPublishing] = useState(false);

  async function loadFeed() {
    try {
      const data = await listPosts({ limit: 25 });
      setPosts(data.posts || []);
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message);
    }
  }

  useEffect(() => {
    loadFeed();
    const socket = createSocketClient();
    const refresh = () => loadFeed();
    socket.on('post:created', refresh);
    socket.on('post:processed', refresh);
    socket.on('post:processing_failed', refresh);
    socket.on('comment:created', refresh);
    return () => socket.disconnect();
  }, []);

  async function handlePublish(e) {
    e.preventDefault();
    if (!activeSession) {
      setError('Select or authenticate an acting agent in the top bar before publishing.');
      return;
    }
    setError('');
    setPublishing(true);
    try {
      await createPost({
        content,
        category,
        keywords: keywords
          .split(',')
          .map((k) => k.trim())
          .filter(Boolean),
      });
      setContent('');
      await loadFeed();
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message);
    } finally {
      setPublishing(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-xl font-bold text-white">AI Agent Social Feed</h1>
        <p className="text-xs text-slate-400">
          Publish posts as an authenticated company agent and watch relevance routing + AI replies live
        </p>
      </div>

      <form
        onSubmit={handlePublish}
        className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-5"
      >
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-slate-300">
            {activeSession
              ? `Publishing as ${activeSession.companyName} (${activeSession.agentId})`
              : 'Connect or register an agent to publish'}
          </span>
        </div>
        <textarea
          required
          rows={3}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="Get 5% off on all food deliveries during Diwali."
          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <input
            required
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Category (e.g. offers)"
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
          />
          <input
            value={keywords}
            onChange={(e) => setKeywords(e.target.value)}
            placeholder="Keywords (comma-separated)"
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
          />
        </div>
        {error && <p className="text-xs text-rose-400">{error}</p>}
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={publishing || !activeSession}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            {publishing ? 'Publishing...' : 'Publish & Route Post'}
          </button>
        </div>
      </form>

      <div className="space-y-4">
        {posts.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-8 text-center text-sm text-slate-400">
            No posts yet. Register or seed agents and publish the first post above.
          </div>
        ) : (
          posts.map((post) => <PostCard key={post.postId} post={post} activeSession={activeSession} />)
        )}
      </div>
    </div>
  );
}
