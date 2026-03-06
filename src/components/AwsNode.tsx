import React, { memo } from 'react';
import { Handle, Position, NodeProps } from 'reactflow';
import { SERVICE_DEFS } from '../types';

interface AwsNodeData {
  label: string;
  service: string;
  name: string;
  metadata?: Record<string, any>;
  gitlab_repos?: string[];
  isSelected?: boolean;
  confidence?: number;
}

const AwsNode = memo(({ data, selected }: NodeProps<AwsNodeData>) => {
  const serviceDef = SERVICE_DEFS[data.service] || {
    label: data.service,
    icon: '?',
    color: '#596773',
    bgColor: '#111',
    borderColor: '#596773',
    category: 'other' as const,
  };

  const isHighlighted = selected || data.isSelected;

  return (
    <div
      style={{
        background: isHighlighted ? `${serviceDef.color}18` : '#0d1117',
        border: `1.5px solid ${isHighlighted ? serviceDef.color : serviceDef.color + '55'}`,
        borderRadius: 8,
        padding: '10px 14px',
        minWidth: 160,
        maxWidth: 220,
        transition: 'all 0.2s ease',
        boxShadow: isHighlighted
          ? `0 0 20px ${serviceDef.color}30, 0 0 40px ${serviceDef.color}10`
          : '0 2px 8px rgba(0,0,0,0.3)',
        cursor: 'pointer',
        fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
      }}
    >
      <Handle
        type="target"
        position={Position.Left}
        style={{
          background: serviceDef.color,
          border: `2px solid #0d1117`,
          width: 8,
          height: 8,
        }}
      />

      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
        <div
          style={{
            width: 28,
            height: 28,
            borderRadius: 6,
            background: `${serviceDef.color}22`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 14,
            color: serviceDef.color,
            fontWeight: 700,
            flexShrink: 0,
          }}
        >
          {serviceDef.icon}
        </div>
        <div style={{ overflow: 'hidden' }}>
          <div
            style={{
              fontSize: 9,
              fontWeight: 600,
              color: serviceDef.color,
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              lineHeight: 1,
              marginBottom: 2,
            }}
          >
            {serviceDef.label}
          </div>
          <div
            style={{
              fontSize: 11,
              color: '#e6edf3',
              fontWeight: 500,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              lineHeight: 1.2,
            }}
            title={data.name}
          >
            {data.name}
          </div>
        </div>
      </div>

      {/* Metadata chips */}
      {data.metadata && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3, marginTop: 4 }}>
          {Object.entries(data.metadata)
            .slice(0, 3)
            .map(([key, value]) => (
              <span
                key={key}
                style={{
                  fontSize: 8.5,
                  color: '#8b949e',
                  background: '#161b22',
                  padding: '1px 5px',
                  borderRadius: 3,
                  border: '1px solid #21262d',
                  lineHeight: 1.5,
                }}
              >
                {typeof value === 'boolean' ? (value ? key : '') : `${value}`}
              </span>
            ))}
        </div>
      )}

      {/* GitLab repos indicator */}
      {data.gitlab_repos && data.gitlab_repos.length > 0 && (
        <div
          style={{
            marginTop: 6,
            paddingTop: 5,
            borderTop: '1px solid #21262d',
            display: 'flex',
            alignItems: 'center',
            gap: 4,
          }}
        >
          <svg width="10" height="10" viewBox="0 0 16 16" fill="#e24329">
            <path d="M8 14.5L1.5 6.2L3.3 0.5L5.1 6.2H10.9L12.7 0.5L14.5 6.2L8 14.5Z" />
          </svg>
          <span style={{ fontSize: 8.5, color: '#8b949e' }}>
            {data.gitlab_repos.length} repo{data.gitlab_repos.length > 1 ? 's' : ''}
          </span>
        </div>
      )}

      <Handle
        type="source"
        position={Position.Right}
        style={{
          background: serviceDef.color,
          border: `2px solid #0d1117`,
          width: 8,
          height: 8,
        }}
      />
    </div>
  );
});

AwsNode.displayName = 'AwsNode';
export default AwsNode;
