import React from 'react';
import { Upload, Search, Filter, ChevronDown, ChevronRight } from 'lucide-react';
import {
  SERVICE_DEFS,
  CATEGORY_COLORS,
  CATEGORY_LABELS,
  RELATION_STYLES,
  AwsServiceCategory,
  InfraGraph,
} from '../types';

interface SidebarProps {
  graph: InfraGraph;
  activeFilters: Set<string>;
  onToggleFilter: (service: string) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  confidenceThreshold: number;
  onConfidenceChange: (v: number) => void;
  onLoadJson: (data: InfraGraph) => void;
  showLegend: boolean;
  onToggleLegend: () => void;
  onOpenScanner: () => void;
}

export default function Sidebar({
  graph,
  activeFilters,
  onToggleFilter,
  searchQuery,
  onSearchChange,
  confidenceThreshold,
  onConfidenceChange,
  onLoadJson,
  showLegend,
  onToggleLegend,
  onOpenScanner,
}: SidebarProps) {
  // Group nodes by category
  const categoryGroups: Record<string, { count: number; services: Record<string, number> }> = {};
  graph.nodes.forEach((n) => {
    const def = SERVICE_DEFS[n.service];
    const cat = def?.category || 'other';
    if (!categoryGroups[cat]) categoryGroups[cat] = { count: 0, services: {} };
    categoryGroups[cat].count++;
    categoryGroups[cat].services[n.service] = (categoryGroups[cat].services[n.service] || 0) + 1;
  });

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const data = JSON.parse(ev.target?.result as string);
        onLoadJson(data);
      } catch (err) {
        alert('Invalid JSON file');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div
      style={{
        width: 260,
        background: '#0d1117',
        borderRight: '1px solid #21262d',
        height: '100%',
        overflow: 'auto',
        fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Logo/Title */}
      <div style={{ padding: '16px 16px 12px', borderBottom: '1px solid #21262d' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
          <div
            style={{
              width: 28,
              height: 28,
              borderRadius: 6,
              background: 'linear-gradient(135deg, #FF9900 0%, #E7157B 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 14,
            }}
          >
            ⬡
          </div>
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#e6edf3' }}>AWS Infra Graph</div>
            <div style={{ fontSize: 9, color: '#8b949e' }}>Infrastructure Discovery</div>
          </div>
        </div>
      </div>

      {/* Stats Bar */}
      <div style={{ padding: '10px 16px', borderBottom: '1px solid #21262d', display: 'flex', gap: 8 }}>
        <div
          style={{
            flex: 1,
            background: '#161b22',
            borderRadius: 6,
            padding: '6px 8px',
            textAlign: 'center',
            border: '1px solid #21262d',
          }}
        >
          <div style={{ fontSize: 16, fontWeight: 700, color: '#58a6ff' }}>{graph.nodes.length}</div>
          <div style={{ fontSize: 8, color: '#8b949e', textTransform: 'uppercase' }}>Nodes</div>
        </div>
        <div
          style={{
            flex: 1,
            background: '#161b22',
            borderRadius: 6,
            padding: '6px 8px',
            textAlign: 'center',
            border: '1px solid #21262d',
          }}
        >
          <div style={{ fontSize: 16, fontWeight: 700, color: '#E7157B' }}>{graph.edges.length}</div>
          <div style={{ fontSize: 8, color: '#8b949e', textTransform: 'uppercase' }}>Edges</div>
        </div>
        <div
          style={{
            flex: 1,
            background: '#161b22',
            borderRadius: 6,
            padding: '6px 8px',
            textAlign: 'center',
            border: '1px solid #21262d',
          }}
        >
          <div style={{ fontSize: 16, fontWeight: 700, color: '#3fb950' }}>
            {new Set(graph.nodes.map((n) => n.service)).size}
          </div>
          <div style={{ fontSize: 8, color: '#8b949e', textTransform: 'uppercase' }}>Types</div>
        </div>
      </div>

      {/* Search */}
      <div style={{ padding: '10px 16px', borderBottom: '1px solid #21262d' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            background: '#161b22',
            border: '1px solid #21262d',
            borderRadius: 6,
            padding: '6px 10px',
          }}
        >
          <Search size={12} color="#8b949e" />
          <input
            type="text"
            placeholder="Search resources..."
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            style={{
              background: 'none',
              border: 'none',
              outline: 'none',
              color: '#e6edf3',
              fontSize: 11,
              fontFamily: 'inherit',
              width: '100%',
            }}
          />
        </div>
      </div>

      {/* Upload JSON */}
      <div style={{ padding: '8px 16px', borderBottom: '1px solid #21262d' }}>
        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            padding: '7px 0',
            background: '#161b22',
            border: '1px dashed #30363d',
            borderRadius: 6,
            cursor: 'pointer',
            fontSize: 10,
            color: '#8b949e',
            transition: 'border-color 0.15s',
          }}
          onMouseEnter={(e) => {
            (e.currentTarget as HTMLLabelElement).style.borderColor = '#58a6ff';
          }}
          onMouseLeave={(e) => {
            (e.currentTarget as HTMLLabelElement).style.borderColor = '#30363d';
          }}
        >
          <Upload size={12} />
          Load discovery JSON
          <input type="file" accept=".json" onChange={handleFileUpload} style={{ display: 'none' }} />
        </label>
      </div>

      {/* Live Scan Button */}
      <div style={{ padding: '8px 16px', borderBottom: '1px solid #21262d' }}>
        <button
          onClick={onOpenScanner}
          style={{
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            padding: '7px 0',
            background: 'linear-gradient(135deg, #0e2a2b 0%, #153a47 100%)',
            border: '1px solid #1a4d5c',
            borderRadius: 6,
            cursor: 'pointer',
            fontSize: 10,
            fontWeight: 700,
            color: '#58a6ff',
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
            transition: 'all 0.2s',
            boxShadow: '0 0 10px rgba(88, 166, 255, 0.1)',
          }}
          onMouseEnter={(e) => {
            (e.currentTarget as HTMLButtonElement).style.borderColor = '#58a6ff';
            (e.currentTarget as HTMLButtonElement).style.boxShadow = '0 0 15px rgba(88, 166, 255, 0.3)';
          }}
          onMouseLeave={(e) => {
            (e.currentTarget as HTMLButtonElement).style.borderColor = '#1a4d5c';
            (e.currentTarget as HTMLButtonElement).style.boxShadow = '0 0 10px rgba(88, 166, 255, 0.1)';
          }}
        >
          <div style={{
            width: 8,
            height: 8,
            borderRadius: '50%',
            background: '#3fb950',
            boxShadow: '0 0 8px #3fb950',
            animation: 'pulse 2s infinite'
          }} />
          Run Live Discovery
        </button>
      </div>

      {/* Confidence Slider */}
      <div style={{ padding: '10px 16px', borderBottom: '1px solid #21262d' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <span style={{ fontSize: 10, color: '#8b949e', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
            <Filter size={10} /> CONFIDENCE
          </span>
          <span
            style={{
              fontSize: 10,
              fontWeight: 700,
              color:
                confidenceThreshold >= 0.9 ? '#3fb950' : confidenceThreshold >= 0.7 ? '#d29922' : '#f85149',
            }}
          >
            ≥ {Math.round(confidenceThreshold * 100)}%
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          value={confidenceThreshold * 100}
          onChange={(e) => onConfidenceChange(Number(e.target.value) / 100)}
          style={{ width: '100%', accentColor: '#58a6ff' }}
        />
      </div>

      {/* Service Filters */}
      <div style={{ flex: 1, overflow: 'auto', padding: '8px 0' }}>
        <div style={{ padding: '4px 16px', fontSize: 10, color: '#8b949e', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
          SERVICES
        </div>

        {Object.entries(categoryGroups).map(([cat, data]) => (
          <div key={cat} style={{ marginBottom: 4 }}>
            <div
              style={{
                padding: '5px 16px',
                fontSize: 9,
                color: CATEGORY_COLORS[cat as AwsServiceCategory] || '#8b949e',
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                display: 'flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <div
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: 2,
                  background: CATEGORY_COLORS[cat as AwsServiceCategory] || '#596773',
                }}
              />
              {CATEGORY_LABELS[cat as AwsServiceCategory] || cat} ({data.count})
            </div>
            {Object.entries(data.services).map(([service, count]) => {
              const def = SERVICE_DEFS[service];
              const isActive = activeFilters.has(service);
              return (
                <div
                  key={service}
                  onClick={() => onToggleFilter(service)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '4px 16px 4px 28px',
                    cursor: 'pointer',
                    fontSize: 10,
                    color: isActive ? '#e6edf3' : '#484f58',
                    transition: 'all 0.15s',
                  }}
                >
                  <div
                    style={{
                      width: 14,
                      height: 14,
                      borderRadius: 3,
                      border: `1.5px solid ${isActive ? def?.color || '#596773' : '#30363d'}`,
                      background: isActive ? `${def?.color || '#596773'}33` : 'transparent',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 8,
                      transition: 'all 0.15s',
                    }}
                  >
                    {isActive && '✓'}
                  </div>
                  <span style={{ flex: 1 }}>{def?.icon} {def?.label || service}</span>
                  <span style={{ fontSize: 9, color: '#484f58' }}>{count}</span>
                </div>
              );
            })}
          </div>
        ))}
      </div>

      {/* Legend */}
      <div style={{ borderTop: '1px solid #21262d' }}>
        <div
          onClick={onToggleLegend}
          style={{
            padding: '8px 16px',
            fontSize: 10,
            color: '#8b949e',
            fontWeight: 600,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: 4,
          }}
        >
          {showLegend ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          EDGE LEGEND
        </div>
        {showLegend && (
          <div style={{ padding: '0 16px 10px' }}>
            {Object.entries(RELATION_STYLES).map(([key, style]) => (
              <div key={key} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 3, fontSize: 9 }}>
                <svg width="24" height="8">
                  <line
                    x1="0"
                    y1="4"
                    x2="24"
                    y2="4"
                    stroke={style.color}
                    strokeWidth="1.5"
                    strokeDasharray={style.dash || 'none'}
                  />
                </svg>
                <span style={{ color: '#8b949e' }}>{style.label}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Region */}
      {graph.metadata?.region && (
        <div
          style={{
            padding: '8px 16px',
            borderTop: '1px solid #21262d',
            fontSize: 9,
            color: '#484f58',
            textAlign: 'center',
          }}
        >
          Region: {graph.metadata.region} • Account: {graph.metadata.account_id || 'N/A'}
        </div>
      )}
    </div>
  );
}
