import React from 'react';
import { Database, Radio } from 'lucide-react';

export default function DataSourceBadge({ dataSource = 'synthetic', provider = '', compact = false }) {
  const isReal = (dataSource || '').toLowerCase() === 'real';

  if (isReal) {
    return (
      <span
        className="inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/30"
        title={provider ? `Source: ${provider}` : 'Live historical market data'}
      >
        <Radio className="w-2.5 h-2.5 text-emerald-400" />
        <span>{compact ? 'Real' : 'Live Data'}</span>
      </span>
    );
  }

  return (
    <span
      className="inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/35"
      title={provider ? `Synthetic fallback (${provider})` : 'Synthetic demo dataset'}
    >
      <Database className="w-2.5 h-2.5 text-amber-400" />
      <span>Demo data</span>
    </span>
  );
}
