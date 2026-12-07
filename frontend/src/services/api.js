const API_BASE = '/api';

export const api = {
  // Assets
  async getAssets(params = {}) {
    const query = new URLSearchParams();
    if (params.category && params.category !== 'all') query.append('category', params.category);
    if (params.risk_level && params.risk_level !== 'all') query.append('risk_level', params.risk_level);
    if (params.search) query.append('search', params.search);

    const res = await fetch(`${API_BASE}/assets?${query.toString()}`);
    if (!res.ok) throw new Error('Failed to fetch assets');
    return res.json();
  },

  async getAssetDetail(symbol) {
    const res = await fetch(`${API_BASE}/assets/${symbol}`);
    if (!res.ok) throw new Error(`Failed to fetch details for ${symbol}`);
    return res.json();
  },

  async getCategories() {
    const res = await fetch(`${API_BASE}/assets/categories`);
    if (!res.ok) throw new Error('Failed to fetch categories');
    return res.json();
  },

  async refreshMarketData() {
    const res = await fetch(`${API_BASE}/assets/refresh-market-data`, { method: 'POST' });
    if (!res.ok) throw new Error('Failed to refresh live market data');
    return res.json();
  },

  // Market
  async getMarketOverview() {
    const res = await fetch(`${API_BASE}/market/overview`);
    if (!res.ok) throw new Error('Failed to fetch market overview');
    return res.json();
  },

  // Simulations
  async getSimulations() {
    const res = await fetch(`${API_BASE}/simulations`);
    if (!res.ok) throw new Error('Failed to fetch simulations');
    return res.json();
  },

  async getSimulationById(id) {
    const res = await fetch(`${API_BASE}/simulations/${id}`);
    if (!res.ok) throw new Error(`Failed to fetch simulation ${id}`);
    return res.json();
  },

  async createSimulation(data) {
    const res = await fetch(`${API_BASE}/simulations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Failed to create simulation' }));
      throw new Error(err.detail || 'Simulation error');
    }
    return res.json();
  },

  async deleteSimulation(id) {
    const res = await fetch(`${API_BASE}/simulations/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('Failed to delete simulation');
    return res.json();
  },

  // Risk
  async analyzePortfolioRisk(data) {
    const res = await fetch(`${API_BASE}/risk/analyze-portfolio`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Risk calculation failed' }));
      throw new Error(err.detail || 'Risk calculation error');
    }
    return res.json();
  },

  async analyzeAssetRisk(symbol) {
    const res = await fetch(`${API_BASE}/risk/analyze-asset/${symbol}`);
    if (!res.ok) throw new Error(`Risk analysis failed for ${symbol}`);
    return res.json();
  },

  // Scenarios
  async compareScenarios(data) {
    const res = await fetch(`${API_BASE}/scenarios/compare`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Scenario comparison failed' }));
      throw new Error(err.detail || 'Scenario comparison error');
    }
    return res.json();
  },

  async getScenarioPresets() {
    const res = await fetch(`${API_BASE}/scenarios/presets`);
    if (!res.ok) throw new Error('Failed to load presets');
    return res.json();
  },

  // AI Assistant & Conversations
  async askAI(question, context = {}) {
    const res = await fetch(`${API_BASE}/assistant/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question,
        conversation_id: context.conversationId || null,
        portfolio_id: context.portfolio?.id || null,
        portfolio_context: context.portfolio || null,
        scenario_context: context.scenario || null,
        asset_context: context.asset || null
      })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'AI assistant response error' }));
      throw new Error(err.detail || 'AI assistant response error');
    }
    return res.json();
  },

  async streamAI({ question, conversationId = null, portfolio = null, scenario = null, asset = null, signal, onEvent }) {
    const res = await fetch(`${API_BASE}/assistant/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        question,
        conversation_id: conversationId,
        portfolio_id: portfolio?.id || null,
        portfolio_context: portfolio || null,
        scenario_context: scenario || null,
        asset_context: asset || null
      })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Unable to process chat message right now.' }));
      throw new Error(err.detail || 'Unable to process chat message right now.');
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) continue;
        const jsonStr = line.slice(5).trim();
        if (!jsonStr) continue;
        try {
          const ev = JSON.parse(jsonStr);
          if (onEvent) onEvent(ev);
        } catch {
          // ignore partial JSON parse errors
        }
      }
    }
  },

  async getAssistantStatus() {
    const res = await fetch(`${API_BASE}/assistant/status`);
    if (!res.ok) return { gemini_key_present: false, fallback_hint: '' };
    return res.json();
  },

  async getConversations() {
    const res = await fetch(`${API_BASE}/assistant/conversations`);
    if (!res.ok) throw new Error('Failed to load conversations');
    return res.json();
  },

  async createConversation() {
    const res = await fetch(`${API_BASE}/assistant/conversations`, { method: 'POST' });
    if (!res.ok) throw new Error('Failed to create conversation');
    return res.json();
  },

  async getConversation(id) {
    const res = await fetch(`${API_BASE}/assistant/conversations/${id}`);
    if (!res.ok) throw new Error('Failed to load conversation');
    return res.json();
  },

  async deleteConversation(id) {
    const res = await fetch(`${API_BASE}/assistant/conversations/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('Failed to delete conversation');
    return res.json();
  },

  // Time ROI & Productivity Activities
  async getTimeROI() {
    const res = await fetch(`${API_BASE}/time-roi`);
    if (!res.ok) throw new Error('Failed to load Time ROI data');
    return res.json();
  },

  async createTimeActivity(data) {
    const res = await fetch(`${API_BASE}/time-roi/activities`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Failed to add activity' }));
      throw new Error(err.detail || 'Failed to add activity');
    }
    return res.json();
  },

  async updateTimeActivity(id, data) {
    const res = await fetch(`${API_BASE}/time-roi/activities/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Failed to update activity' }));
      throw new Error(err.detail || 'Failed to update activity');
    }
    return res.json();
  },

  async deleteTimeActivity(id) {
    const res = await fetch(`${API_BASE}/time-roi/activities/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('Failed to delete activity');
    return res.json();
  },

  async resetTimeActivities() {
    const res = await fetch(`${API_BASE}/time-roi/reset`, { method: 'POST' });
    if (!res.ok) throw new Error('Failed to reset activities');
    return res.json();
  },

  // Machine Learning Insights
  async getMLRiskClusters() {
    const res = await fetch(`${API_BASE}/ml/risk-clusters`);
    if (!res.ok) throw new Error('Failed to load ML risk clusters');
    return res.json();
  },

  async getMLVolatilityForecast(symbol = 'RELIANCE') {
    const res = await fetch(`${API_BASE}/ml/volatility-forecast?symbol=${encodeURIComponent(symbol)}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Failed to run volatility forecast' }));
      throw new Error(err.detail || 'Failed to run volatility forecast');
    }
    return res.json();
  },

  async getMLVolatilityForecastAll() {
    const res = await fetch(`${API_BASE}/ml/volatility-forecast-all`);
    if (!res.ok) throw new Error('Failed to run multi-asset volatility forecast summary');
    return res.json();
  }
};
