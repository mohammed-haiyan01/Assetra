import React, { useState, useRef, useEffect } from 'react';
import {
  Bot,
  Send,
  Sparkles,
  ArrowRight,
  RefreshCw,
  Lightbulb
} from 'lucide-react';
import { api } from '../services/api';

const QUICK_PROMPTS = [
  "What is portfolio diversification?",
  "Why is my portfolio considered risky?",
  "Explain volatility in simple terms.",
  "What are the risks of investing heavily in cryptocurrency?",
  "How does adding gold reduce portfolio volatility?",
  "Explain the Sharpe Ratio using an intuitive analogy."
];

export default function AIAssistantView({ currentPortfolio, initialPrompt }) {
  const [messages, setMessages] = useState([
    {
      id: 'welcome',
      role: 'assistant',
      content: `### Welcome to ASSETRA AI Financial Assistant

I am your educational decision-support tutor. My goal is to help you master **modern portfolio theory**, demystify **risk metrics**, and analyze your **virtual investment allocations**.

**What would you like to explore today?**
• Ask me to interpret your current simulated portfolio risk
• Learn why diversification acts as a downside shock absorber
• Understand mathematical concepts like Value-at-Risk (VaR) or Sharpe Ratio

*Click any suggested question below or type your own question to begin.*`,
      concepts: ['Educational Simulation', 'Portfolio Theory', 'Risk Literacy'],
      followups: [
        'Why is my portfolio considered risky?',
        'What is portfolio diversification?',
        'Explain volatility in simple terms.'
      ]
    }
  ]);
  const [inputQuery, setInputQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading]);

  useEffect(() => {
    if (initialPrompt && initialPrompt.trim() !== '') {
      handleSendMessage(initialPrompt);
    }
  }, [initialPrompt]);

  const handleSendMessage = async (queryText) => {
    const text = queryText || inputQuery;
    if (!text || text.trim() === '' || loading) return;

    const userMsg = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: text
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputQuery('');
    setLoading(true);

    try {
      const res = await api.askAI(text, { portfolio: currentPortfolio });
      const aiMsg = {
        id: `ai-${Date.now()}`,
        role: 'assistant',
        content: res.answer,
        concepts: res.educational_concepts || [],
        followups: res.suggested_followups || []
      };
      setMessages((prev) => [...prev, aiMsg]);
    } catch (err) {
      console.error(err);
      setMessages((prev) => [
        ...prev,
        {
          id: `ai-err-${Date.now()}`,
          role: 'assistant',
          content: 'Sorry, I encountered an issue generating that explanation. Please try asking again.',
          concepts: []
        }
      ]);
    } finally {
      setLoading(false);
    }
  };

  const renderFormattedText = (content) => {
    return content.split('\n\n').map((paragraph, idx) => {
      if (paragraph.startsWith('### ')) {
        return (
          <h3 key={idx} className="text-base font-bold text-slate-100 mt-2 mb-1">
            {paragraph.replace('### ', '')}
          </h3>
        );
      }
      if (paragraph.startsWith('• ') || paragraph.includes('\n• ')) {
        const items = paragraph.split('\n').filter((l) => l.startsWith('• '));
        return (
          <ul key={idx} className="space-y-1.5 my-2">
            {items.map((it, iIdx) => (
              <li key={iIdx} className="flex items-start gap-2 text-xs text-slate-300">
                <span className="w-1.5 h-1.5 rounded-full bg-[#7C3AED] mt-1.5 shrink-0" />
                <span dangerouslySetInnerHTML={{ __html: it.replace('• ', '').replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>') }} />
              </li>
            ))}
          </ul>
        );
      }
      return (
        <p
          key={idx}
          className="text-xs text-slate-300 leading-relaxed"
          dangerouslySetInnerHTML={{ __html: paragraph.replace(/\*\*(.*?)\*\*/g, '<strong class="text-slate-100">$1</strong>') }}
        />
      );
    });
  };

  return (
    <div className="h-[calc(100vh-10rem)] flex flex-col glass-card rounded-2xl border border-[#7C3AED]/30 overflow-hidden glow-ai">
      {/* Assistant Header (Royal Purple AI Accent) */}
      <div className="p-4 border-b border-emerald-950 bg-[#0B1914] flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#7C3AED] flex items-center justify-center text-white shadow-md shadow-[#7C3AED]/30">
            <Bot className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-slate-100">Assetra AI Educational Tutor</h2>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[#7C3AED]/20 text-violet-300 border border-[#7C3AED]/40">
                AI Decision Support
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Grounded in active simulation (Vol: {currentPortfolio?.metrics?.annualized_volatility || 0}%, Sharpe: {currentPortfolio?.metrics?.sharpe_ratio || 0})
            </p>
          </div>
        </div>

        <button
          onClick={() => setMessages(messages.slice(0, 1))}
          className="p-1.5 text-slate-400 hover:text-slate-200 hover:bg-emerald-950 rounded-lg text-xs flex items-center gap-1.5 transition-colors"
          title="Reset conversation"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Reset</span>
        </button>
      </div>

      {/* Messages Scroll Area */}
      <div className="flex-1 overflow-y-auto p-5 space-y-5 bg-[#07110D]/50">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex items-start gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            {msg.role === 'assistant' && (
              <div className="w-8 h-8 rounded-lg bg-[#7C3AED]/20 border border-[#7C3AED]/40 flex items-center justify-center text-violet-300 shrink-0 mt-1">
                <Sparkles className="w-4 h-4" />
              </div>
            )}

            <div
              className={`max-w-2xl rounded-2xl p-4 text-xs ${
                msg.role === 'user'
                  ? 'bg-[#10B981] text-[#07110D] font-semibold ml-12'
                  : 'bg-[#0B1914] border border-[#7C3AED]/25 mr-12 space-y-3'
              }`}
            >
              {msg.role === 'user' ? (
                <p className="text-[#07110D] text-xs font-semibold">{msg.content}</p>
              ) : (
                <>
                  <div className="space-y-2.5">
                    {renderFormattedText(msg.content)}
                  </div>

                  {msg.concepts && msg.concepts.length > 0 && (
                    <div className="pt-2 border-t border-emerald-950 flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] text-slate-500 font-mono">Concepts:</span>
                      {msg.concepts.map((c) => (
                        <span key={c} className="text-[10px] font-medium bg-[#7C3AED]/15 text-violet-300 px-2 py-0.5 rounded-full border border-[#7C3AED]/30">
                          {c}
                        </span>
                      ))}
                    </div>
                  )}

                  {msg.followups && msg.followups.length > 0 && (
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

        {loading && (
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-[#7C3AED]/20 border border-[#7C3AED]/40 flex items-center justify-center text-violet-300 shrink-0">
              <Sparkles className="w-4 h-4 animate-spin" />
            </div>
            <div className="bg-[#0B1914] border border-[#7C3AED]/30 rounded-2xl p-4 text-xs text-slate-400 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#7C3AED] animate-ping" />
              <span>Analyzing portfolio data and formulating educational explanation...</span>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Quick Prompts Bar */}
      <div className="px-4 py-2 border-t border-emerald-950 bg-[#07110D]/80 overflow-x-auto scrollbar-none flex items-center gap-2">
        <Lightbulb className="w-3.5 h-3.5 text-violet-400 shrink-0" />
        {QUICK_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            onClick={() => handleSendMessage(prompt)}
            className="text-[11px] text-slate-300 hover:text-white bg-[#0B1914] hover:bg-[#7C3AED]/20 border border-[#7C3AED]/30 px-3 py-1 rounded-full whitespace-nowrap transition-colors"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Input Area */}
      <div className="p-4 border-t border-emerald-950 bg-[#0B1914]">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSendMessage();
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={inputQuery}
            onChange={(e) => setInputQuery(e.target.value)}
            placeholder="Ask anything about financial risk, portfolio simulation, or volatility..."
            className="flex-1 bg-[#07110D] border border-emerald-900/60 rounded-xl px-4 py-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#7C3AED]"
          />
          <button
            type="submit"
            disabled={loading || !inputQuery.trim()}
            className="px-4 py-2.5 rounded-xl bg-[#7C3AED] hover:bg-violet-500 disabled:opacity-50 text-white font-semibold text-xs transition-colors flex items-center gap-1.5 shadow-md shadow-[#7C3AED]/25"
          >
            <span>Ask</span>
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>

        <div className="mt-2 text-[10px] text-slate-500 flex items-center justify-between">
          <span>Assetra AI Engine • Powered by NumPy &amp; Generative AI</span>
          <span>Never guarantees profits • Educational simulator only</span>
        </div>
      </div>
    </div>
  );
}
