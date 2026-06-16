import ReactFlow, { MarkerType } from 'reactflow'
import 'reactflow/dist/style.css'
import { useGraphData } from './hooks/useGraphData'
import { useState } from 'react'
import { useAISummary } from './hooks/useAISummary'
import SidePanel from './components/SidePanel'
import SearchBar from './components/SearchBar'
import { Background, Controls, BackgroundVariant } from 'reactflow'
import FileNode from './components/FileNode';

const nodeTypes = {fileNode: FileNode}
const edgetypes = {}

export default function App() {
  const { nodes, edges, loading, error, loadGraph } = useGraphData()
  const { summary, loadingSummary, summaryError, fetchSummary } = useAISummary()
  const [selectedFile, setSelectedFile] = useState(null)

  if (loading) return <div>Loading graph...</div>
  if (error) return <div>Error: {error}</div>

  const styledEdges = edges.map((edge, i) => ({
  ...edge,
  source: edge.target,
  target: edge.source,
  // type: 'smoothstep',
  markerEnd: { type: MarkerType.ArrowClosed, color: '#569cd6' },
  style: { stroke: '#569cd6', strokeWidth: 1.5 },
  pathOptions: { offset: 15 + (i % 3) * 10, borderRadius: 8 },
  }))

  const styledNodes = nodes.map(node => ({
    ...node,
    type:'fileNode',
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
          nodeTypes={nodeTypes}
          edgetypes={edgetypes}
          onNodeClick={handleNodeClick}
          defaultViewport={{ x: 100, y: 60, zoom: 1.4 }}
          minZoom={0.2}
          maxZoom={3}
         >
          <Background
            variant={BackgroundVariant.Cross}
            gap={50}
            size={1.5}
            color="#2a2a2a" />
          <Controls
            // style={{
            //   button: { background: '#c25959', color: '#914c4c', border: '1px solid #b81717' }}} 
              />
        </ReactFlow>
      </div>
    </div>
  )
}