import ReactFlow, { MarkerType } from 'reactflow'
import 'reactflow/dist/style.css'
import { useGraphData } from './hooks/useGraphData'
import { useState } from 'react'
import { useAISummary } from './hooks/useAISummary'
import SidePanel from './components/SidePanel'
import SearchBar from './components/SearchBar'
import { Background, Controls, BackgroundVariant, MiniMap } from 'reactflow'
import FileNode from './components/FileNode';
import FolderNode from './components/FolderNode'

const nodeTypes = {
  fileNode: FileNode,
  folderNode: FolderNode
}
const edgetypes = {}
const edgesBySource = {}

const [repoName, setRepoName] = useState('repo visualiser')

function handleSearch(url) {
  // extract repo name from URL like https://github.com/user/my-repo
  const parts = url.replace(/\/$/, '').split('/')
  const name = parts[parts.length - 1] || url
  setRepoName(name)
  loadGraph(url)
}


export default function App() {
  const { nodes, edges, loading, error, loadGraph } = useGraphData()
  const { summary, loadingSummary, summaryError, fetchSummary } = useAISummary()
  const [selectedFile, setSelectedFile] = useState(null)

  if (loading) return <div>Loading graph...</div>
  if (error) return <div>Error: {error}</div>

  const styledEdges = edges.map((edge, i) => {
    const sourceFolder = edge.source.split('/')[0]
    const targetFolder = edge.target.split('/')[0]
    const isCrossFolder = sourceFolder !== targetFolder

    const sourceKey = edge.target  // (after swap, original target becomes source)
    edgesBySource[sourceKey] = (edgesBySource[sourceKey] || 0) + 1
    const siblingIndex = edgesBySource[sourceKey] - 1

    return {
      ...edge,
      source: edge.target,
      target: edge.source,
      // type: 'smoothstep',
      markerEnd: { type: MarkerType.ArrowClosed, color: isCrossFolder ? '#f0883e' : '#569cd6' },
      style: {
        stroke: isCrossFolder ? '#f0883e' : '#569cd6',
        strokeWidth: isCrossFolder ? 2.5 : 1.5,
        opacity: isCrossFolder ? 1 : 0.5,
      },
      zIndex: isCrossFolder ? 500 : 1,
      pathOptions: { offset: (siblingIndex - 1) * 20, borderRadius: 8 },
    }
  })

  const styledNodes = nodes.map(node => ({
    ...node,
    type: node.data?.isFolder ? 'folderNode' : 'fileNode',
    zIndex: node.data?.isFolder ? 0 : 10,
  }))


  function handleNodeClick(_event, node) {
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
      display: 'flex',
      flexDirection: 'row',
      background: '#0d1117',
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
          fitView
          fitViewOptions={{
            padding: 0.15,
            minZoom: 0.4,
            maxZoom: 0.85,
          }}
          minZoom={0.1}
          maxZoom={2}
        >

          <MiniMap
            nodeColor={(node) => {
              const ext = node.data?.label?.split('.').pop()
              const colors = { py: '#3572A5', js: '#f1e05a', jsx: '#61dafb', ts: '#3178c6' }
              return colors[ext] || '#569cd6'
            }}
            style={{ background: '#1a1a1a', border: '1px solid #333' }}
            maskColor="rgba(0,0,0,0.4)"
          />
          {/* <Background */}
          {/* // variant={BackgroundVariant.Cross}
            // gap={50}
            // size={1.5}
            // color="#2a2a2a" /> */}
          {/* <Background
            variant={BackgroundVariant.Lines}
            gap={32}
            size={0.5}
            color="#2a2a2a" 
            /> */}
          <Controls
          // style={{
          //   button: { background: '#c25959', color: '#914c4c', border: '1px solid #b81717' }}} 
          />
        </ReactFlow>
      </div>
    </div>
  )
}