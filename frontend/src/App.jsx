import ReactFlow, { Background, Controls, MarkerType } from 'reactflow'
import 'reactflow/dist/style.css'
import { useGraphData } from './hooks/useGraphData'
import { useState } from 'react'
import { useAISummary } from './hooks/useAISummary'
import SidePanel from './components/SidePanel'

export default function App() {
  const { nodes, edges, loading, error } = useGraphData()
  const { summary, loadingSummary, summaryError, fetchSummary } = useAISummary()
  const [selectedFile, setSelectedFile] = useState(null)
  const nodetypes={}
  const edgetypes={}

  if (loading) return <div>Loading graph...</div>
  if (error)   return <div>Error: {error}</div>

  const styledEdges = edges.map(edge => ({
  ...edge,
  source: edge.target,
  target: edge.source,
  markerEnd: { type: MarkerType.ArrowClosed },
  }))

    function handleNodeClick(event, node) {
    setSelectedFile(node.id)
    fetchSummary(node.id)
  }

  return (
    <div style={{ width: '100vw', height: '100vh' , position : 'relative'}}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodetypes={nodetypes}
        edgetypes={edgetypes}
        onNodeClick={handleNodeClick}
        fitView
      >
        <Background />
        <Controls />
      </ReactFlow>

      <SidePanel
        selectedFile={selectedFile}
        summary={summary}
        loading={loadingSummary}
        error={summaryError}
        onClose={() => setSelectedFile(null)}
      />
    </div>
  )
}