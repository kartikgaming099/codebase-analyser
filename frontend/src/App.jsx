import ReactFlow, { MarkerType } from 'reactflow'
import 'reactflow/dist/style.css'
import { useGraphData } from './hooks/useGraphData'
import { useState } from 'react'
import { useAISummary } from './hooks/useAISummary'
import SidePanel from './components/SidePanel'
import SearchBar from './components/SearchBar'
import { Background, Controls, BackgroundVariant } from 'reactflow'

const nodetypes = {}
const edgetypes = {}

export default function App() {
  const { nodes, edges, loading, error, loadGraph } = useGraphData()
  const { summary, loadingSummary, summaryError, fetchSummary } = useAISummary()
  const [selectedFile, setSelectedFile] = useState(null)

  if (loading) return <div>Loading graph...</div>
  if (error) return <div>Error: {error}</div>

  const styledEdges = edges.map(edge => ({
    ...edge,
    source: edge.target,
    target: edge.source,
    // type: 'smoothstep',
    markerEnd: { type: MarkerType.ArrowClosed },
    style: { stroke: '#f6f7f8', strokeWidth: 2 },
  }))

  const styledNodes = nodes.map(node => ({
    ...node,
    style: {
      background: '#252121',
      color: '#e0e0e0',
      border: '1px solid #faf8f7',
      borderRadius: '8px',
      padding: '10px 16px',
      fontSize: '13px',
      fontFamily: 'ui-monospace, "Cascadia Code", monospace',
      boxShadow: '0 2px 6px rgba(0,0,0,0.3)',
    }
  }))


  function handleNodeClick(event, node) {
    setSelectedFile(node.id)
    fetchSummary(node.id)
  }

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      width: '100vw',
      height: '100vh',
      display: 'flex'
    }}>
      <SidePanel
        selectedFile={selectedFile}
        summary={summary}
        loading={loadingSummary}
        error={summaryError}
        onClose={() => setSelectedFile(null)}
      />
      <div style={{ flex: 1, position: 'relative', minWidth: 0, height: '100%' }}>
        <SearchBar onSearch={(url) => loadGraph(url)} />

        <ReactFlow
          nodes={styledNodes}
          edges={styledEdges}
          nodetypes={nodetypes}
          edgetypes={edgetypes}
          onNodeClick={handleNodeClick}
          defaultViewport={{ x: 100, y: 60, zoom: 1.4 }}
          minZoom={0.2}
          maxZoom={3}
         >
          <Background
            variant={BackgroundVariant.Dots}
            gap={20}
            size={1}
            color="#333" />
          <Controls
            style={{
              button: { background: '#2d2d2d', color: '#fff', border: '1px solid #444' }
            }} />
        </ReactFlow>
      </div>
    </div>
  )
}