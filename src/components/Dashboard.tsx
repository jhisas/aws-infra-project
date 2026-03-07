import React, { useState, useCallback, useMemo, useEffect } from 'react';
import CytoscapeGraph from './CytoscapeGraph';
import Sidebar from './Sidebar';
import DetailPanel from './DetailPanel';
import { AwsAuthModal } from './AwsAuthModal';
import { MOCK_INFRASTRUCTURE } from '../data/mock-infrastructure';
import { InfraGraph, InfraNode, SERVICE_DEFS } from '../types';

function Dashboard() {
  const [graph, setGraph] = useState<InfraGraph>(MOCK_INFRASTRUCTURE);
  const [selectedNode, setSelectedNode] = useState<InfraNode | null>(null);
  const [activeFilters, setActiveFilters] = useState<Set<string>>(
    new Set(Object.keys(SERVICE_DEFS))
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [confidenceThreshold, setConfidenceThreshold] = useState(0.75);
  const [showLegend, setShowLegend] = useState(false);
  const [dataSource, setDataSource] = useState<'mock' | 'live'>('mock');
  const [showAuthModal, setShowAuthModal] = useState(false);

  // Auto-load discovery data if available
  useEffect(() => {
    fetch('/discovery-output.json')
      .then(res => {
        if (!res.ok) throw new Error('No discovery data');
        return res.json();
      })
      .then((data: InfraGraph) => {
        if (data.nodes && data.nodes.length > 0) {
          setGraph(data);
          setActiveFilters(new Set(data.nodes.map(n => n.service)));
          setDataSource('live');
          console.log(`Loaded ${data.nodes.length} nodes, ${data.edges.length} edges`);
        }
      })
      .catch(() => {
        console.log('No discovery data, using mock. Run "npm run discover".');
      });
  }, []);

  // Filter the graph
  const filteredGraph = useMemo(() => {
    let filteredNodes = graph.nodes.filter(n => activeFilters.has(n.service));

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      filteredNodes = filteredNodes.filter(n =>
        n.name.toLowerCase().includes(q) ||
        n.service.toLowerCase().includes(q) ||
        n.id.toLowerCase().includes(q) ||
        n.gitlab_repos?.some(r => r.toLowerCase().includes(q)) ||
        Object.values(n.tags || {}).some(v => v.toLowerCase().includes(q))
      );
    }

    const nodeIds = new Set(filteredNodes.map(n => n.id));
    const filteredEdges = graph.edges.filter(
      e => nodeIds.has(e.source) && nodeIds.has(e.target)
    );

    return { ...graph, nodes: filteredNodes, edges: filteredEdges };
  }, [graph, activeFilters, searchQuery]);

  const handleNodeClick = useCallback((infraNode: InfraNode) => {
    setSelectedNode(infraNode);
  }, []);

  const handlePaneClick = useCallback(() => {
    setSelectedNode(null);
  }, []);

  const handleToggleFilter = useCallback((service: string) => {
    setActiveFilters(prev => {
      const next = new Set(prev);
      if (next.has(service)) next.delete(service);
      else next.add(service);
      return next;
    });
  }, []);

  const handleLoadJson = useCallback((data: InfraGraph) => {
    setGraph(data);
    setSelectedNode(null);
    setActiveFilters(new Set(data.nodes.map(n => n.service)));
    setDataSource('live');
  }, []);

  const handleNavigate = useCallback((nodeId: string) => {
    const infraNode = graph.nodes.find(n => n.id === nodeId);
    if (infraNode) setSelectedNode(infraNode);
  }, [graph]);

  const visibleEdgeCount = useMemo(() =>
    filteredGraph.edges.filter(e => (e.confidence ?? 1) >= confidenceThreshold).length,
    [filteredGraph.edges, confidenceThreshold]
  );

  return (
    <div style={{ display: 'flex', height: '100vh', width: '100vw', background: '#010409' }}>
      <Sidebar
        graph={filteredGraph}
        activeFilters={activeFilters}
        onToggleFilter={handleToggleFilter}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        confidenceThreshold={confidenceThreshold}
        onConfidenceChange={setConfidenceThreshold}
        onLoadJson={handleLoadJson}
        showLegend={showLegend}
        onToggleLegend={() => setShowLegend(!showLegend)}
        onOpenScanner={() => setShowAuthModal(true)}
      />

      <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
        {/* Top bar */}
        <div style={{
          position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10,
          padding: '8px 16px',
          background: 'linear-gradient(180deg, #010409 0%, #01040900 100%)',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          pointerEvents: 'none',
        }}>
          <div style={{ fontSize: 10, color: '#484f58', fontFamily: "'JetBrains Mono', monospace" }}>
            {dataSource === 'live' && <span style={{ color: '#3fb950', marginRight: 8 }}>● LIVE DATA</span>}
            {dataSource === 'mock' && <span style={{ color: '#d29922', marginRight: 8 }}>● MOCK DATA</span>}
            {filteredGraph.nodes.length} nodes • {visibleEdgeCount} edges
            {searchQuery && ` • "${searchQuery}"`}
            {confidenceThreshold > 0 && ` • confidence ≥ ${Math.round(confidenceThreshold * 100)}%`}
          </div>
          <div style={{ fontSize: 10, color: '#484f58', fontFamily: "'JetBrains Mono', monospace" }}>
            Scroll to zoom • Drag to pan • Click node for details
          </div>
        </div>

        <CytoscapeGraph
          graph={filteredGraph}
          selectedNode={selectedNode}
          onNodeClick={handleNodeClick}
          onPaneClick={handlePaneClick}
          confidenceThreshold={confidenceThreshold}
        />
      </div>

      {selectedNode && (
        <DetailPanel
          node={selectedNode}
          edges={graph.edges}
          allNodes={graph.nodes}
          onClose={() => setSelectedNode(null)}
          onNavigate={handleNavigate}
        />
      )}

      {showAuthModal && (
        <AwsAuthModal
          onClose={() => setShowAuthModal(false)}
          onScanComplete={(data) => {
            handleLoadJson(data);
            setShowAuthModal(false);
          }}
        />
      )}
    </div>
  );
}

export default Dashboard;
