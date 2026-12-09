import React, { useState, useRef, useEffect } from 'react';
import {
  Bot,
  Send,
  Sparkles,
  ArrowRight,
  Plus,
  Square,
  Copy,
  Check,
  Trash2,
  MessageSquare,
  WifiOff,
  Lightbulb
} from 'lucide-react';
import { api } from '../services/api';

const MAX_MESSAGE_LENGTH = 1000;

const QUICK_PROMPTS = [
  'Why is my portfolio considered risky?',
  'What are the risks of investing heavily in cryptocurrency?',
  'How does adding gold reduce overall portfolio volatility?',
  'Summarize my Time ROI activity metrics.',
  'Explain the Sharpe Ratio using an intuitive analogy.'
];

const WELCOME_MESSAGE = {
  id: 'welcome',
  role: 'assistant',
  mode: 'offline',
  content: `### Welcome to ASSETRA AI Financial Assistant

I am your conversational educational financial tutor grounded in your **active portfolio metrics** (weights, volatility, VaR, Sharpe, HHI) and **SQLite Time ROI data**.

• Ask multi-turn follow-up questions like *"Why is that risky?"*
• Explore portfolio risk, diversification, and Time ROI efficiency
• Educational insights only — never trade recommendations or guaranteed returns.`,
  concepts: ['Educational Tutor', 'Multi-Turn Chat', 'Grounded Metrics'],
  followups: [
    'What are the risks of investing heavily in cryptocurrency?',
    'Why is my portfolio considered risky?',
    'Summarize my Time ROI activity metrics.'
  ]
};

export default function AIAssistantView({ currentPortfolio, initialPrompt }) {
  const [conversations, setConversations] = useState([]);
  const [activeConvId, setActiveConvId] = useState(() => {
    try {
      const saved = localStorage.getItem('assetra_active_chat_id');
      return saved ? Number(saved) : null;
    } catch {
      return null;
    }
  });
  const [messages, setMessages] = useState([WELCOME_MESSAGE]);
  const [inputQuery, setInputQuery] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [copiedId, setCopiedId] = useState(null);
  const [chatError, setChatError] = useState('');
  const [lastMode, setLastMode] = useState('offline');
  const [activeProvider, setActiveProvider] = useState('offline');
  const [activeModel, setActiveModel] = useState('');
  const [offlineHint, setOfflineHint] = useState('');

  const abortRef = useRef(null);
  const messagesEndRef = useRef(null);
  const handledInitialRef = useRef('');
  const userActedRef = useRef(false);
  const pendingCreateRef = useRef(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, streaming]);

  useEffect(() => {
    try {
      if (activeConvId) {
        localStorage.setItem('assetra_active_chat_id', String(activeConvId));
      } else {
        localStorage.removeItem('assetra_active_chat_id');
      }
    } catch {
      // ignore storage errors
    }
  }, [activeConvId]);

  const loadConversationsList = async () => {
    try {
      const list = await api.getConversations();
      setConversations(list);
      return list;
    } catch {
      return [];
    }
  };

  const openConversation = async (convId, isUserAction = true) => {
    if (isUserAction) userActedRef.current = true;
    try {
      setChatError('');
      const detail = await api.getConversation(convId);
      if (!isUserAction && userActedRef.current) return;
      setActiveConvId(detail.id);
      if (detail.messages && detail.messages.length > 0) {
        setMessages(detail.messages);
        const lastAi = [...detail.messages].reverse().find((m) => m.role === 'assistant');
        if (lastAi?.mode) {
          setLastMode(lastAi.mode);
          if (lastAi.mode === 'openrouter') {
            setActiveProvider(lastAi.provider || 'OpenRouter');
            if (lastAi.model) setActiveModel(lastAi.model);
          } else {
            setActiveProvider('offline');
          }
        }
      } else {
        setMessages([WELCOME_MESSAGE]);
      }
    } catch {
      if (!isUserAction && userActedRef.current) return;
      setActiveConvId(null);
      setMessages([WELCOME_MESSAGE]);
    }
  };

  useEffect(() => {
    let mounted = true;
    (async () => {
      api.getAssistantStatus().then((st) => {
        if (!mounted) return;
        if (st?.fallback_hint) setOfflineHint(st.fallback_hint);
        if (st?.configured && st?.model) {
          setActiveProvider(st.provider || 'OpenRouter');
          setActiveModel(st.model);
          setLastMode((prev) => (prev === 'offline' ? 'openrouter' : prev));
        } else {
          setActiveProvider('offline');
          setActiveModel('');
          setLastMode('offline');
        }
      }).catch(() => {});
      const list = await loadConversationsList();
      if (!mounted || userActedRef.current) return;
      if (initialPrompt && initialPrompt.trim() !== '') return;
      if (activeConvId && list.some((c) => c.id === activeConvId)) {
        await openConversation(activeConvId, false);
      } else if (list.length > 0 && !activeConvId) {
        await openConversation(list[0].id, false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (
      initialPrompt &&
      initialPrompt.trim() !== '' &&
      handledInitialRef.current !== initialPrompt
    ) {
      handledInitialRef.current = initialPrompt;
      handleSendMessage(initialPrompt, null);
    }
  }, [initialPrompt]);

  const handleNewChat = async () => {
    userActedRef.current = true;
    if (streaming && abortRef.current) {
      abortRef.current.abort();
    }
    setChatError('');
    setActiveConvId(null);
    setMessages([WELCOME_MESSAGE]);

    const createPromise = api.createConversation()
      .then(async (created) => {
        if (pendingCreateRef.current === createPromise) {
          setActiveConvId(created.id);
          await loadConversationsList();
        }
        return created.id;
      })
      .catch(() => null)
      .finally(() => {
        if (pendingCreateRef.current === createPromise) {
          pendingCreateRef.current = null;
        }
      });
    pendingCreateRef.current = createPromise;
  };

  const handleDeleteConversation = async (id, e) => {
    e.stopPropagation();
    try {
      await api.deleteConversation(id);
      if (activeConvId === id) {
        setActiveConvId(null);
        setMessages([WELCOME_MESSAGE]);
      }
      await loadConversationsList();
    } catch {
      // ignore
    }
  };

  const handleStopStreaming = () => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setStreaming(false);
  };

  const handleCopyMessage = async (id, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // fallback ignored
    }
  };

  const handleSendMessage = async (queryText, overrideConvId = undefined) => {
    userActedRef.current = true;
    const text = (queryText !== undefined ? queryText : inputQuery).trim();
    if (!text || streaming) return;

    if (text.length > MAX_MESSAGE_LENGTH) {
      setChatError(`Message exceeds ${MAX_MESSAGE_LENGTH} character limit.`);
      return;
    }

    setChatError('');
    let targetConvId = overrideConvId !== undefined ? overrideConvId : activeConvId;

    const userMsg = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: text
    };
    const aiMsgId = `ai-${Date.now()}`;
    const placeholderAiMsg = {
      id: aiMsgId,
      role: 'assistant',
      mode: 'offline',
      content: '',
      concepts: [],
      followups: [],
      isStreaming: true
    };

    setMessages((prev) => [...prev, userMsg, placeholderAiMsg]);
    if (queryText === undefined) setInputQuery('');
    setStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      if (overrideConvId === undefined && targetConvId === null && pendingCreateRef.current) {
        targetConvId = await pendingCreateRef.current;
      }
      await api.streamAI({
        question: text,
        conversationId: targetConvId,
        portfolio: currentPortfolio,
        signal: controller.signal,
        onEvent: (ev) => {
          if (ev.type === 'meta') {
            if (ev.conversation_id) setActiveConvId(ev.conversation_id);
            if (ev.mode) {
              setLastMode(ev.mode);
              setActiveProvider(ev.mode === 'openrouter' ? (ev.provider || 'OpenRouter') : 'offline');
              if (ev.model) setActiveModel(ev.model);
            }
            setMessages((prev) =>
              prev.map((m) =>
                m.id === aiMsgId
                  ? {
                      ...m,
                      mode: ev.mode || 'offline',
                      provider: ev.provider || (ev.mode === 'openrouter' ? 'OpenRouter' : 'offline'),
                      model: ev.model || null,
                      concepts: ev.concepts || [],
                      followups: ev.followups || []
                    }
                  : m
              )
            );
          } else if (ev.type === 'chunk') {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === aiMsgId ? { ...m, content: (m.content || '') + (ev.text || '') } : m
              )
            );
          } else if (ev.type === 'done') {
            if (ev.conversation_id) setActiveConvId(ev.conversation_id);
            if (ev.mode) {
              setLastMode(ev.mode);
              setActiveProvider(ev.mode === 'openrouter' ? (ev.provider || 'OpenRouter') : 'offline');
              if (ev.model) setActiveModel(ev.model);
            }
            setMessages((prev) =>
              prev.map((m) =>
                m.id === aiMsgId
                  ? {
                      ...m,
                      content: ev.answer || m.content,
                      mode: ev.mode || m.mode,
                      provider: ev.provider || m.provider,
                      model: ev.model || m.model,
                      concepts: ev.concepts || m.concepts,
                      followups: ev.followups || m.followups,
                      isStreaming: false
                    }
                  : m
              )
            );
          }
        }
      });
      await loadConversationsList();
    } catch (err) {
      if (err.name === 'AbortError') {
        setMessages((prev) =>
          prev.map((m) => (m.id === aiMsgId ? { ...m, isStreaming: false } : m))
        );
        await loadConversationsList();
      } else {
        setChatError(err.message || 'Could not complete chat turn. Please try again.');
        setMessages((prev) => prev.filter((m) => !(m.id === aiMsgId && !m.content)));
      }
    } finally {
      abortRef.current = null;
      setStreaming(false);
    }
  };

  const renderFormattedText = (content) => {
    if (!content) return null;
    return content.split('\n\n').map((paragraph, idx) => {
      if (paragraph.startsWith('### ')) {
        return (
          <h3 key={idx} className="text-base font-bold text-slate-100 mt-1 mb-1">
            {paragraph.replace('### ', '')}
          </h3>
        );
      }
      if (paragraph.startsWith('• ') || paragraph.includes('\n• ')) {
        const items = paragraph.split('\n').filter((l) => l.startsWith('• '));
        return (
          <ul key={idx} className="space-y-1.5 my-1.5">
            {items.map((it, iIdx) => (
              <li key={iIdx} className="flex items-start gap-2 text-xs text-slate-300">
                <span className="w-1.5 h-1.5 rounded-full bg-[#7C3AED] mt-1.5 shrink-0" />
                <span
                  dangerouslySetInnerHTML={{
                    __html: it.replace('• ', '').replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
                  }}
                />
              </li>
            ))}
          </ul>
        );
      }
      return (
        <p
          key={idx}
          className="text-xs text-slate-300 leading-relaxed"
          dangerouslySetInnerHTML={{
            __html: paragraph.replace(/\*\*(.*?)\*\*/g, '<strong class="text-slate-100">$1</strong>')
          }}
        />
      );
    });
  };

  return (
    <div className="h-[calc(100vh-10rem)] grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Saved Chat History Panel (3 cols on desktop) */}
      <aside className="lg:col-span-3 glass-card rounded-2xl border border-[#7C3AED]/25 bg-[#0B1914] p-3 flex flex-col overflow-hidden">
        <button
          onClick={handleNewChat}
          data-testid="new-chat-btn"
          className="w-full py-2.5 px-3 rounded-xl bg-[#7C3AED] hover:bg-violet-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors shadow-md shadow-[#7C3AED]/25 shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>New chat</span>
        </button>

        <div className="mt-3 mb-1.5 px-1 flex items-center justify-between text-[10px] font-mono uppercase text-slate-400">
          <span>Saved Chats (SQLite)</span>
          <span>{conversations.length}</span>
        </div>

        <div className="flex-1 overflow-y-auto space-y-1.5 pr-0.5" data-testid="saved-chats-list">
          {conversations.length === 0 ? (
            <p className="text-[11px] text-slate-500 px-2 py-4 text-center">
              No saved chats yet. Ask a question to begin.
            </p>
          ) : (
            conversations.map((conv) => {
              const isActive = activeConvId === conv.id;
              return (
                <div
                  key={conv.id}
                  onClick={() => openConversation(conv.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && openConversation(conv.id)}
                  className={`group flex items-center justify-between gap-2 p-2.5 rounded-xl text-xs cursor-pointer border transition-all ${
                    isActive
                      ? 'bg-[#7C3AED]/20 border-[#7C3AED]/45 text-violet-200'
                      : 'bg-[#07110D]/70 border-emerald-950 text-slate-300 hover:border-[#7C3AED]/30'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <MessageSquare className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                    <span className="truncate font-medium">{conv.title}</span>
                  </div>
                  <button
                    onClick={(e) => handleDeleteConversation(conv.id, e)}
                    aria-label={`Delete chat ${conv.title}`}
                    className="opacity-60 hover:opacity-100 p-1 text-slate-400 hover:text-rose-400 shrink-0"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Active Conversational Chat Window (9 cols) */}
      <div className="lg:col-span-9 flex flex-col glass-card rounded-2xl border border-[#7C3AED]/30 overflow-hidden glow-ai">
        {/* Assistant Header */}
        <div className="p-4 border-b border-emerald-950 bg-[#0B1914] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#7C3AED] flex items-center justify-center text-white shadow-md shadow-[#7C3AED]/30">
              <Bot className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold text-slate-100">Assetra AI Educational Tutor</h2>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[#7C3AED]/20 text-violet-300 border border-[#7C3AED]/40">
                  Conversational
                </span>
                {lastMode === 'openrouter' && activeModel ? (
                  <span
                    data-testid="provider-model-badge"
                    title={`Active AI provider: ${activeProvider} (${activeModel})`}
                    className="inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded-full bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/35"
                  >
                    <Sparkles className="w-2.5 h-2.5" />
                    {activeProvider}: {activeModel}
                  </span>
                ) : (
                  <span
                    data-testid="offline-mode-badge"
                    title={offlineHint || 'Running in built-in Offline mode'}
                    className="inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/35"
                  >
                    <WifiOff className="w-2.5 h-2.5" />
                    Offline mode
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400">
                Grounded in {currentPortfolio?.name || 'active portfolio'} (Vol: {currentPortfolio?.metrics?.annualized_volatility ?? 0}%, Sharpe: {currentPortfolio?.metrics?.sharpe_ratio ?? 0}) &amp; Time ROI
              </p>
            </div>
          </div>

          <button
            onClick={handleNewChat}
            className="lg:hidden px-3 py-1.5 rounded-lg bg-[#7C3AED]/20 text-violet-300 border border-[#7C3AED]/40 text-xs font-medium flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New chat</span>
          </button>
        </div>

        {/* Messages Area */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 bg-[#07110D]/50">
          {messages.map((msg) => (
            <div
              key={msg.id}
              data-testid={msg.role === 'user' ? 'chat-msg-user' : 'chat-msg-assistant'}
              className={`flex items-start gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              {msg.role === 'assistant' && (
                <div className="w-8 h-8 rounded-lg bg-[#7C3AED]/20 border border-[#7C3AED]/40 flex items-center justify-center text-violet-300 shrink-0 mt-1">
                  <Sparkles className={`w-4 h-4 ${msg.isStreaming ? 'animate-pulse' : ''}`} />
                </div>
              )}

              <div
                className={`max-w-2xl rounded-2xl p-4 text-xs ${
                  msg.role === 'user'
                    ? 'bg-[#10B981] text-[#07110D] font-semibold ml-12'
                    : 'bg-[#0B1914] border border-[#7C3AED]/25 mr-12 space-y-3 w-full'
                }`}
              >
                {msg.role === 'user' ? (
                  <p className="text-[#07110D] text-xs font-semibold">{msg.content}</p>
                ) : (
                  <>
                    {/* Assistant message toolbar: Mode badge + Copy button */}
                    <div className="flex items-center justify-between gap-2 pb-1 border-b border-emerald-950/70">
                      <div className="flex items-center gap-2">
                        {msg.mode === 'offline' ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                            <WifiOff className="w-2.5 h-2.5" />
                            Offline mode
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded bg-[#7C3AED]/20 text-violet-300 border border-[#7C3AED]/30">
                            <Sparkles className="w-2.5 h-2.5" />
                            {msg.model ? `${msg.provider || 'OpenRouter'}: ${msg.model}` : (msg.provider || 'OpenRouter AI')}
                          </span>
                        )}

                        {msg.isStreaming && (
                          <span
                            data-testid="typing-indicator"
                            className="inline-flex items-center gap-1 text-[11px] font-mono text-violet-300"
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-[#7C3AED] animate-bounce" />
                            <span className="w-1.5 h-1.5 rounded-full bg-[#7C3AED] animate-bounce [animation-delay:0.15s]" />
                            <span className="w-1.5 h-1.5 rounded-full bg-[#7C3AED] animate-bounce [animation-delay:0.3s]" />
                            <span className="ml-1">Typing...</span>
                          </span>
                        )}
                      </div>

                      {msg.content && (
                        <button
                          onClick={() => handleCopyMessage(msg.id, msg.content)}
                          aria-label="Copy answer"
                          data-testid="copy-answer-btn"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#07110D] hover:bg-emerald-950 text-slate-300 border border-emerald-900/60 text-[10px] font-mono transition-colors"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="w-3 h-3 text-[#10B981]" />
                              <span className="text-[#10B981]">Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>

                    <div className="space-y-2.5">
                      {msg.content ? (
                        renderFormattedText(msg.content)
                      ) : (
                        <p className="text-xs text-slate-400 italic">Thinking...</p>
                      )}
                    </div>

                    {!msg.isStreaming && msg.concepts && msg.concepts.length > 0 && (
                      <div className="pt-2 border-t border-emerald-950 flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] text-slate-500 font-mono">Concepts:</span>
                        {msg.concepts.map((c) => (
                          <span
                            key={c}
                            className="text-[10px] font-medium bg-[#7C3AED]/15 text-violet-300 px-2 py-0.5 rounded-full border border-[#7C3AED]/30"
                          >
                            {c}
                          </span>
                        ))}
                      </div>
                    )}

                    {!msg.isStreaming && msg.followups && msg.followups.length > 0 && (
                      <div className="pt-2 space-y-1">
                        <span className="text-[10px] font-semibold text-violet-300 uppercase tracking-wider block">
                          Explore Follow-ups:
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {msg.followups.map((f) => (
                            <button
                              key={f}
                              onClick={() => handleSendMessage(f)}
                              className="text-[11px] text-slate-300 bg-[#07110D] hover:bg-[#7C3AED]/20 hover:text-white px-2.5 py-1 rounded-lg border border-[#7C3AED]/30 transition-colors text-left flex items-center gap-1.5"
                            >
                              <span>{f}</span>
                              <ArrowRight className="w-2.5 h-2.5 text-violet-400" />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          ))}

          <div ref={messagesEndRef} />
        </div>

        {/* Quick Prompts Bar */}
        <div className="px-4 py-2 border-t border-emerald-950 bg-[#07110D]/80 overflow-x-auto scrollbar-none flex items-center gap-2 shrink-0">
          <Lightbulb className="w-3.5 h-3.5 text-violet-400 shrink-0" />
          {QUICK_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              disabled={streaming}
              onClick={() => handleSendMessage(prompt)}
              className="text-[11px] text-slate-300 hover:text-white disabled:opacity-50 bg-[#0B1914] hover:bg-[#7C3AED]/20 border border-[#7C3AED]/30 px-3 py-1 rounded-full whitespace-nowrap transition-colors"
            >
              {prompt}
            </button>
          ))}
        </div>

        {/* Error Toast if Validation / Rate Limit Triggered */}
        {chatError && (
          <div className="px-4 py-2 bg-rose-950/70 border-t border-rose-500/40 text-xs text-rose-200">
            {chatError}
          </div>
        )}

        {/* Input Area with Stop + Character Counter */}
        <div className="p-4 border-t border-emerald-950 bg-[#0B1914] shrink-0">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              maxLength={MAX_MESSAGE_LENGTH}
              value={inputQuery}
              onChange={(e) => setInputQuery(e.target.value)}
              placeholder="Ask anything about financial risk, portfolio simulation, or volatility..."
              className="flex-1 bg-[#07110D] border border-emerald-900/60 rounded-xl px-4 py-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#7C3AED]"
            />

            {streaming ? (
              <button
                type="button"
                onClick={handleStopStreaming}
                data-testid="stop-stream-btn"
                className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs transition-colors flex items-center gap-1.5 shadow-md"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!inputQuery.trim()}
                className="px-4 py-2.5 rounded-xl bg-[#7C3AED] hover:bg-violet-500 disabled:opacity-50 text-white font-semibold text-xs transition-colors flex items-center gap-1.5 shadow-md shadow-[#7C3AED]/25"
              >
                <span>Ask</span>
                <Send className="w-3.5 h-3.5" />
              </button>
            )}
          </form>

          <div className="mt-2 text-[10px] text-slate-500 flex items-center justify-between">
            <span>Assetra AI Engine • Grounded in Portfolio &amp; Time ROI Data</span>
            <span className="font-mono">
              {inputQuery.length} / {MAX_MESSAGE_LENGTH} chars
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
