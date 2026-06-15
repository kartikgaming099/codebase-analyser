import ReactFlow, { Background, Controls } from 'reactflow'
import 'reactflow/dist/style.css'
import { useGraphData } from './hooks/useGraphData'

export default function App() {
  const { nodes, edges, loading, error } = useGraphData()
  const nodetypes={}
  const edgetypes={}

  if (loading) return <div>Loading graph...</div>
  if (error)   return <div>Error: {error}</div>

  return (
    <div style={{ width: '100vw', height: '100vh' }}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodetypes={nodetypes}
        edgetypes={edgetypes}
        fitView
      >
        <Background />
        <Controls />
      </ReactFlow>
    </div>
  )
}