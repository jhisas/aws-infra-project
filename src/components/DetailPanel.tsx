import React from 'react';
import { X, ExternalLink, GitBranch, Tag, Server, Activity } from 'lucide-react';
import { InfraNode, InfraEdge, SERVICE_DEFS, RELATION_STYLES } from '../types';

interface DetailPanelProps {
  node: InfraNode;
  edges: InfraEdge[];
  allNodes: InfraNode[];
  onClose: () => void;
  onNavigate: (nodeId: string) => void;
}

export default function DetailPanel({ node, edges, allNodes, onClose, onNavigate }: DetailPanelProps) {
  const serviceDef = SERVICE_DEFS[node.service] || {
    label: node.service,
    icon: '?',
    color: '#596773',
    bgColor: '#111',
    borderColor: '#596773',
  };

  const inbound = edges.filter((e) => e.target === node.id);
  const outbound = edges.filter((e) => e.source === node.id);
  const nodeMap = new Map(allNodes.map((n) => [n.id, n]));

  const getNodeName = (id: string) => nodeMap.get(id)?.name || id;
  const getNodeService = (id: string) => {
    const n = nodeMap.get(id);
    return n ? SERVICE_DEFS[n.service]?.label || n.service : '';
  };
  const getNodeColor = (id: string) => {
    const n = nodeMap.get(id);
    return n ? SERVICE_DEFS[n.service]?.color || '#596773' : '#596773';
  };

  return (
    <div
      style={{
        width: 320,
        background: '#0d1117',
        borderLeft: '1px solid #21262d',
        height: '100%',
        overflow: 'auto',
        fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
      }}
    >
      {/* Header */}
      <div
        style={{
          padding: '16px 16px 12px',
          borderBottom: `2px solid ${serviceDef.color}40`,
          background: `${serviceDef.color}08`,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 8,
                background: `${serviceDef.color}22`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 18,
                color: serviceDef.color,
              }}
            >
              {serviceDef.icon}
            </div>
            <div>
              <div style={{ fontSize: 10, color: serviceDef.color, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                {serviceDef.label}
              </div>
              <div style={{ fontSize: 13, color: '#e6edf3', fontWeight: 600 }}>{node.name}</div>
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              color: '#8b949e',
              cursor: 'pointer',
              padding: 4,
            }}
          >
            <X size={16} />
          </button>
        </div>
        {node.arn && (
          <div
            style={{
              marginTop: 8,
              fontSize: 9,
              color: '#8b949e',
              background: '#161b22',
              padding: '4px 8px',
              borderRadius: 4,
              wordBreak: 'break-all',
              border: '1px solid #21262d',
            }}
          >
            {node.arn}
          </div>
        )}
      </div>

      {/* Tags */}
      {node.tags && Object.keys(node.tags).length > 0 && (
        <div style={{ padding: '12px 16px', borderBottom: '1px solid #21262d' }}>
          <div style={{ fontSize: 10, color: '#8b949e', fontWeight: 600, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 5 }}>
            <Tag size={11} /> TAGS
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {Object.entries(node.tags).map(([k, v]) => (
              <span
                key={k}
                style={{
                  fontSize: 9,
                  color: '#c9d1d9',
                  background: '#161b22',
                  padding: '2px 6px',
                  borderRadius: 3,
                  border: '1px solid #21262d',
                }}
              >
                {k}: <span style={{ color: serviceDef.color }}>{v}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Metadata */}
      {node.metadata && Object.keys(node.metadata).length > 0 && (
        <div style={{ padding: '12px 16px', borderBottom: '1px solid #21262d' }}>
          <div style={{ fontSize: 10, color: '#8b949e', fontWeight: 600, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 5 }}>
            <Server size={11} /> CONFIGURATION
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {Object.entries(node.metadata).map(([k, v]) => (
              <div key={k} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10 }}>
                <span style={{ color: '#8b949e' }}>{k}</span>
                <span style={{ color: '#e6edf3' }}>{typeof v === 'object' ? JSON.stringify(v) : String(v)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* GitLab Repos */}
      {node.gitlab_repos && node.gitlab_repos.length > 0 && (
        <div style={{ padding: '12px 16px', borderBottom: '1px solid #21262d' }}>
          <div style={{ fontSize: 10, color: '#8b949e', fontWeight: 600, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 5 }}>
            <GitBranch size={11} /> GITLAB REPOS
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {node.gitlab_repos.map((repo) => (
              <div
                key={repo}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 10,
                  color: '#e24329',
                  padding: '4px 8px',
                  background: '#161b22',
                  borderRadius: 4,
                  border: '1px solid #21262d',
                  cursor: 'pointer',
                }}
              >
                <svg width="12" height="12" viewBox="0 0 16 16" fill="#e24329">
                  <path d="M8 14.5L1.5 6.2L3.3 0.5L5.1 6.2H10.9L12.7 0.5L14.5 6.2L8 14.5Z" />
                </svg>
                {repo}
                <ExternalLink size={9} style={{ marginLeft: 'auto', opacity: 0.5 }} />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Connections */}
      {(inbound.length > 0 || outbound.length > 0) && (
        <div style={{ padding: '12px 16px' }}>
          <div style={{ fontSize: 10, color: '#8b949e', fontWeight: 600, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 5 }}>
            <Activity size={11} /> CONNECTIONS ({inbound.length + outbound.length})
          </div>

          {outbound.length > 0 && (
            <div style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 9, color: '#58a6ff', fontWeight: 600, marginBottom: 4, textTransform: 'uppercase' }}>
                Outbound ({outbound.length})
              </div>
              {outbound.map((e, i) => {
                const rel = RELATION_STYLES[e.relation_type] || { color: '#596773', label: e.relation_type };
                return (
                  <div
                    key={i}
                    onClick={() => onNavigate(e.target)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: 10,
                      padding: '5px 8px',
                      background: '#161b22',
                      borderRadius: 4,
                      border: '1px solid #21262d',
                      marginBottom: 3,
                      cursor: 'pointer',
                      transition: 'border-color 0.15s',
                    }}
                    onMouseEnter={(ev) => {
                      (ev.currentTarget as HTMLDivElement).style.borderColor = getNodeColor(e.target);
                    }}
                    onMouseLeave={(ev) => {
                      (ev.currentTarget as HTMLDivElement).style.borderColor = '#21262d';
                    }}
                  >
                    <span style={{ color: rel.color, fontSize: 9, minWidth: 60 }}>{rel.label}</span>
                    <span style={{ color: '#8b949e' }}>→</span>
                    <span style={{ color: '#e6edf3', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {getNodeName(e.target)}
                    </span>
                    <span style={{ color: getNodeColor(e.target), fontSize: 8 }}>{getNodeService(e.target)}</span>
                    {e.confidence !== undefined && (
                      <span
                        style={{
                          fontSize: 8,
                          color: e.confidence >= 0.9 ? '#3fb950' : e.confidence >= 0.7 ? '#d29922' : '#f85149',
                          background: '#0d1117',
                          padding: '0px 3px',
                          borderRadius: 2,
                        }}
                      >
                        {Math.round(e.confidence * 100)}%
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {inbound.length > 0 && (
            <div>
              <div style={{ fontSize: 9, color: '#f0883e', fontWeight: 600, marginBottom: 4, textTransform: 'uppercase' }}>
                Inbound ({inbound.length})
              </div>
              {inbound.map((e, i) => {
                const rel = RELATION_STYLES[e.relation_type] || { color: '#596773', label: e.relation_type };
                return (
                  <div
                    key={i}
                    onClick={() => onNavigate(e.source)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: 10,
                      padding: '5px 8px',
                      background: '#161b22',
                      borderRadius: 4,
                      border: '1px solid #21262d',
                      marginBottom: 3,
                      cursor: 'pointer',
                      transition: 'border-color 0.15s',
                    }}
                    onMouseEnter={(ev) => {
                      (ev.currentTarget as HTMLDivElement).style.borderColor = getNodeColor(e.source);
                    }}
                    onMouseLeave={(ev) => {
                      (ev.currentTarget as HTMLDivElement).style.borderColor = '#21262d';
                    }}
                  >
                    <span style={{ color: getNodeColor(e.source), fontSize: 8, minWidth: 50, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {getNodeService(e.source)}
                    </span>
                    <span style={{ color: '#e6edf3', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {getNodeName(e.source)}
                    </span>
                    <span style={{ color: '#8b949e' }}>→</span>
                    <span style={{ color: rel.color, fontSize: 9 }}>{rel.label}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
