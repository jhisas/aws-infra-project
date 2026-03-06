import React, { useEffect, useRef } from 'react';
import cytoscape, { Core } from 'cytoscape';
import { InfraGraph, InfraNode, SERVICE_DEFS, RELATION_STYLES } from '../types';

interface CytoscapeGraphProps {
    graph: InfraGraph;
    selectedNode: InfraNode | null;
    onNodeClick: (node: InfraNode) => void;
    onPaneClick: () => void;
    confidenceThreshold: number;
}

// Card dimensions
const CARD_W = 200;
const CARD_H = 72;

function esc(s: string) {
    return s
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function truncate(s: string, max: number) {
    return s.length > max ? s.substring(0, max - 1) + '…' : s;
}

/** Render a node as an SVG data URI so Cytoscape can display it as a canvas image */
function buildNodeSVG(n: InfraNode): string {
    const svc = SERVICE_DEFS[n.service];
    const color = svc?.color || '#596773';
    const bgColor = svc?.bgColor || '#0d1117';
    const icon = svc?.icon || '?';
    const serviceLabel = (svc?.label || n.service).toUpperCase();
    const name = truncate(n.name, 28);

    // Metadata chips — pick up to 3 non-internal entries
    const chips = Object.entries(n.metadata || {})
        .filter(([k]) => !k.startsWith('_'))
        .slice(0, 3)
        .map(([k, v]) => {
            const val = typeof v === 'boolean' ? (v ? k : '') : String(v);
            return truncate(val, 12);
        })
        .filter(Boolean);

    const chipsSVG = chips.map((chip, i) => `
    <rect x="${16 + i * 56}" y="50" width="50" height="13" rx="3"
          fill="#161b22" stroke="#21262d" stroke-width="0.5"/>
    <text x="${41 + i * 56}" y="60" text-anchor="middle"
          font-size="7.5" fill="#8b949e" font-family="monospace">${esc(chip)}</text>
  `).join('');

    const repoCount = n.gitlab_repos?.length || 0;
    const repoSVG = repoCount > 0 ? `
    <text x="16" y="60" font-size="8" fill="#e24329" font-family="monospace">⬡</text>
    <text x="26" y="60" font-size="7.5" fill="#8b949e" font-family="monospace">${repoCount} repo${repoCount > 1 ? 's' : ''}</text>
  ` : '';

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}">
    <!-- Card background -->
    <rect x="0" y="0" width="${CARD_W}" height="${CARD_H}" rx="7"
          fill="${bgColor}" stroke="${color}" stroke-width="1.5" stroke-opacity="0.55"/>
    <!-- Left color accent bar -->
    <rect x="0" y="0" width="3" height="${CARD_H}" rx="2" fill="${color}" opacity="0.85"/>
    <!-- Icon circle -->
    <circle cx="22" cy="20" r="10" fill="${color}" opacity="0.15"/>
    <text x="22" y="25" text-anchor="middle" font-size="12" fill="${color}">${esc(icon)}</text>
    <!-- Service type label -->
    <text x="38" y="16" font-size="7.5" fill="${color}" font-family="monospace"
          font-weight="600" letter-spacing="0.08em">${esc(serviceLabel)}</text>
    <!-- Node name -->
    <text x="38" y="29" font-size="10.5" fill="#e6edf3" font-family="monospace"
          font-weight="500">${esc(name)}</text>
    <!-- Divider -->
    <line x1="12" y1="40" x2="${CARD_W - 12}" y2="40" stroke="#21262d" stroke-width="0.7"/>
    <!-- Chips or repo -->
    ${chips.length > 0 ? chipsSVG : repoSVG}
  </svg>`;

    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

/** Same but with a glowing selected state */
function buildSelectedNodeSVG(n: InfraNode): string {
    const svc = SERVICE_DEFS[n.service];
    const color = svc?.color || '#596773';
    const bgColor = svc?.bgColor || '#0d1117';
    const icon = svc?.icon || '?';
    const serviceLabel = (svc?.label || n.service).toUpperCase();
    const name = truncate(n.name, 28);

    const chips = Object.entries(n.metadata || {})
        .filter(([k]) => !k.startsWith('_'))
        .slice(0, 3)
        .map(([, v]) => truncate(typeof v === 'boolean' ? String(v) : String(v), 12))
        .filter(Boolean);

    const chipsSVG = chips.map((chip, i) => `
    <rect x="${16 + i * 56}" y="50" width="50" height="13" rx="3"
          fill="#1c2128" stroke="${color}44" stroke-width="0.7"/>
    <text x="${41 + i * 56}" y="60" text-anchor="middle"
          font-size="7.5" fill="#8b949e" font-family="monospace">${esc(chip)}</text>
  `).join('');

    const repoCount = n.gitlab_repos?.length || 0;
    const repoSVG = repoCount > 0 ? `
    <text x="16" y="60" font-size="8" fill="#e24329">⬡</text>
    <text x="26" y="60" font-size="7.5" fill="#8b949e" font-family="monospace">${repoCount} repo${repoCount > 1 ? 's' : ''}</text>
  ` : '';

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}">
    <!-- Glow outer ring -->
    <rect x="-3" y="-3" width="${CARD_W + 6}" height="${CARD_H + 6}" rx="10"
          fill="none" stroke="${color}" stroke-width="1.5" stroke-opacity="0.4"/>
    <!-- Card background -->
    <rect x="0" y="0" width="${CARD_W}" height="${CARD_H}" rx="7"
          fill="${bgColor}" stroke="${color}" stroke-width="2" stroke-opacity="0.9"/>
    <!-- Left accent bar -->
    <rect x="0" y="0" width="3" height="${CARD_H}" rx="2" fill="${color}"/>
    <!-- Background tint -->
    <rect x="0" y="0" width="${CARD_W}" height="${CARD_H}" rx="7"
          fill="${color}" opacity="0.06"/>
    <!-- Icon circle -->
    <circle cx="22" cy="20" r="11" fill="${color}" opacity="0.25"/>
    <text x="22" y="25" text-anchor="middle" font-size="13" fill="${color}">${esc(icon)}</text>
    <!-- Service type label -->
    <text x="38" y="16" font-size="7.5" fill="${color}" font-family="monospace"
          font-weight="700" letter-spacing="0.08em">${esc(serviceLabel)}</text>
    <!-- Node name -->
    <text x="38" y="29" font-size="10.5" fill="#ffffff" font-family="monospace"
          font-weight="600">${esc(name)}</text>
    <!-- Divider -->
    <line x1="12" y1="40" x2="${CARD_W - 12}" y2="40" stroke="${color}44" stroke-width="0.7"/>
    ${chips.length > 0 ? chipsSVG : repoSVG}
  </svg>`;

    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

function buildElements(graph: InfraGraph, threshold: number) {
    const nodeSet = new Set(graph.nodes.map(n => n.id));
    const elements: cytoscape.ElementDefinition[] = [];

    for (const n of graph.nodes) {
        const svc = SERVICE_DEFS[n.service];
        const color = svc?.color || '#596773';
        elements.push({
            group: 'nodes',
            data: {
                id: n.id,
                service: n.service,
                color,
                normalImg: buildNodeSVG(n),
                selectedImg: buildSelectedNodeSVG(n),
            },
        });
    }

    // Deduplicate edges (keep best confidence per source+target)
    const bestEdge = new Map<string, InfraGraph['edges'][0]>();
    for (const e of graph.edges) {
        if (!nodeSet.has(e.source) || !nodeSet.has(e.target)) continue;
        if ((e.confidence ?? 1) < threshold) continue;
        const key = `${e.source}__${e.target}`;
        const ex = bestEdge.get(key);
        if (!ex || (e.confidence ?? 0) > (ex.confidence ?? 0)) bestEdge.set(key, e);
    }

    let idx = 0;
    for (const e of bestEdge.values()) {
        const relStyle = RELATION_STYLES[e.relation_type];
        const color = relStyle?.color || '#596773';
        const label = relStyle?.label || e.relation_type;
        elements.push({
            group: 'edges',
            data: {
                id: `e-${idx++}`,
                source: e.source,
                target: e.target,
                color,
                label,
                confidence: e.confidence ?? 1,
                dashed: relStyle?.dash ? '6 3' : undefined,
            },
        });
    }
    return elements;
}

export default function CytoscapeGraph({
    graph,
    selectedNode,
    onNodeClick,
    onPaneClick,
    confidenceThreshold,
}: CytoscapeGraphProps) {
    const containerRef = useRef<HTMLDivElement>(null);
    const cyRef = useRef<Core | null>(null);
    const selectedNodeRef = useRef<string | null>(null);

    // Initialize Cytoscape once
    useEffect(() => {
        if (!containerRef.current) return;

        const cy = cytoscape({
            container: containerRef.current,
            elements: [],
            style: [
                {
                    selector: 'node',
                    style: {
                        shape: 'rectangle',
                        width: CARD_W + 6,
                        height: CARD_H + 6,
                        'background-image': 'data(normalImg)',
                        'background-fit': 'cover',
                        'background-color': 'transparent',
                        'border-width': 0,
                        label: '',
                    },
                },
                {
                    selector: 'node.selected-node',
                    style: {
                        'background-image': 'data(selectedImg)',
                    },
                },
                {
                    selector: 'node.faded',
                    style: { opacity: 0.12 },
                },
                {
                    selector: 'node.highlighted',
                    style: { opacity: 1 },
                },
                {
                    selector: 'edge',
                    style: {
                        'line-color': 'data(color)',
                        'target-arrow-color': 'data(color)',
                        'target-arrow-shape': 'triangle',
                        'arrow-scale': 0.8,
                        width: 1.3,
                        opacity: 0.55,
                        'curve-style': 'taxi',
                        'taxi-direction': 'auto',
                        'taxi-turn': '50%',
                        'line-style': 'data(dashed)' as any,
                        label: 'data(label)',
                        'font-size': 8,
                        'font-family': "'JetBrains Mono', monospace",
                        color: 'data(color)',
                        'text-background-color': '#0d1117',
                        'text-background-opacity': 0.9,
                        'text-background-padding': '3px',
                        'text-background-shape': 'roundrectangle',
                        'edge-text-rotation': 'autorotate',
                    } as any,
                },
                {
                    selector: 'edge.faded',
                    style: { opacity: 0.04, label: '' },
                },
                {
                    selector: 'edge.highlighted',
                    style: { opacity: 1, width: 2.2 },
                },
            ],
            layout: { name: 'preset' },
            minZoom: 0.03,
            maxZoom: 3,
            userZoomingEnabled: true,
            userPanningEnabled: true,
            boxSelectionEnabled: false,
            textureOnViewport: true,
            hideEdgesOnViewport: false,
            hideLabelsOnViewport: true,
            pixelRatio: Math.min(window.devicePixelRatio, 1.5),
        });

        cyRef.current = cy;
        return () => { cy.destroy(); cyRef.current = null; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Re-wire event listeners when callbacks change
    useEffect(() => {
        const cy = cyRef.current;
        if (!cy) return;
        cy.removeAllListeners();
        cy.on('tap', 'node', (evt) => {
            const nodeId = evt.target.id();
            const infraNode = graph.nodes.find(n => n.id === nodeId);
            if (infraNode) onNodeClick(infraNode);
        });
        cy.on('tap', (evt) => {
            if (evt.target === cy) onPaneClick();
        });
    }, [graph, onNodeClick, onPaneClick]);

    // Update graph data
    useEffect(() => {
        const cy = cyRef.current;
        if (!cy) return;

        cy.batch(() => {
            cy.elements().remove();
            cy.add(buildElements(graph, confidenceThreshold));
        });

        // Column layout by category
        const categoryOrder = ['networking', 'compute', 'orchestration', 'integration', 'database', 'storage', 'other'];
        const groups: Record<string, string[]> = {};
        graph.nodes.forEach(n => {
            const cat = SERVICE_DEFS[n.service]?.category || 'other';
            if (!groups[cat]) groups[cat] = [];
            groups[cat].push(n.id);
        });

        let colIndex = 0;
        for (const cat of categoryOrder) {
            const ids = groups[cat];
            if (!ids?.length) continue;
            ids.forEach((id, row) => {
                const jitter = Math.sin(id.length * 7 + row * 3) * 20;
                const cyNode = cy.$(`#${CSS.escape(id)}`);
                if (cyNode.length) cyNode.position({ x: 120 + colIndex * 280 + jitter, y: 80 + row * 130 });
            });
            colIndex++;
        }

        cy.fit(undefined, 50);
    }, [graph, confidenceThreshold]);

    // Selection highlight
    useEffect(() => {
        const cy = cyRef.current;
        if (!cy) return;

        cy.elements().removeClass('faded highlighted selected-node');

        if (!selectedNode) {
            selectedNodeRef.current = null;
            return;
        }

        selectedNodeRef.current = selectedNode.id;
        const sel = cy.$(`#${CSS.escape(selectedNode.id)}`);
        const hood = sel.closedNeighborhood();

        cy.elements().not(hood).addClass('faded');
        hood.addClass('highlighted');
        sel.addClass('selected-node');
    }, [selectedNode]);

    const visibleEdges = graph.edges.filter(e => (e.confidence ?? 1) >= confidenceThreshold).length;

    return (
        <div style={{ position: 'relative', width: '100%', height: '100%' }}>
            <div ref={containerRef} style={{ width: '100%', height: '100%', background: '#010409' }} />

            {/* Status */}
            <div style={{
                position: 'absolute', bottom: 16, right: 16, zIndex: 10,
                background: '#161b22', border: '1px solid #21262d',
                borderRadius: 8, padding: '6px 12px',
                fontSize: 10, color: '#484f58', fontFamily: "'JetBrains Mono', monospace",
                pointerEvents: 'none',
            }}>
                {graph.nodes.length} nodes • {visibleEdges} edges
            </div>

            {/* Zoom controls */}
            <div style={{
                position: 'absolute', bottom: 16, left: 16, zIndex: 10,
                display: 'flex', flexDirection: 'column', gap: 4,
            }}>
                {[
                    { label: '+', fn: () => cyRef.current?.zoom({ level: (cyRef.current.zoom() ?? 1) * 1.3, renderedPosition: { x: (containerRef.current?.offsetWidth ?? 800) / 2, y: (containerRef.current?.offsetHeight ?? 600) / 2 } }) },
                    { label: '−', fn: () => cyRef.current?.zoom({ level: (cyRef.current.zoom() ?? 1) * 0.77, renderedPosition: { x: (containerRef.current?.offsetWidth ?? 800) / 2, y: (containerRef.current?.offsetHeight ?? 600) / 2 } }) },
                    { label: '⊞', fn: () => cyRef.current?.fit(undefined, 50) },
                ].map(btn => (
                    <button key={btn.label} onClick={btn.fn} style={{
                        width: 32, height: 32, background: '#161b22', border: '1px solid #21262d',
                        borderRadius: 6, color: '#8b949e', fontSize: 16, cursor: 'pointer',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}>{btn.label}</button>
                ))}
            </div>
        </div>
    );
}
