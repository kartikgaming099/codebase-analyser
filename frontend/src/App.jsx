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
// const [repoName, setRepoName] = useState('repo visualiser')

export default function App() {
  const { nodes, edges, loading, error, loadGraph } = useGraphData()
  const { summary, loadingSummary, summaryError, fetchSummary } = useAISummary()
  const [selectedFile, setSelectedFile] = useState(null)
  const [repoName, setRepoName] = useState('repo visualiser')

  function handleSearch(url) {
    const parts = url.replace(/\/$/, '').split('/')
    const name = parts[parts.length - 1] || url
    setRepoName(name)
    loadGraph(url)
  }

  if (loading) return <div>Loading graph...</div>
  if (error) return <div>Error: {error}</div>

  function getParentFolder(filePath) {
    const parts = filePath.split('/')
    return parts.slice(0, -1).join('/')
  }

  const styledEdges = edges.map((edge, i) => {
    const sourceParent = getParentFolder(edge.source)
    const targetParent = getParentFolder(edge.target)
    const isCrossFolder = sourceParent !== targetParent

    return {
      ...edge,
      source: edge.target,
      target: edge.source,
      // type: 'smoothstep',
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color: isCrossFolder ? '#f0883e' : '#569cd6',
      },
      style: {
        stroke: isCrossFolder ? '#f0883e' : '#569cd6',
        strokeWidth: isCrossFolder ? 2 : 1.5,
        opacity: isCrossFolder ? 0.9 : 0.6,
      },
      zIndex: isCrossFolder ? 1000 : 1,
    }
  })

  const styledNodes = nodes.map(node => {
    const isRootFolder = node.data?.isFolder && !node.parentId
    return {
      ...node,
      type: node.data?.isFolder ? 'folderNode' : 'fileNode',
      data: isRootFolder ? { ...node.data, label: repoName + '/' } : node.data,
      zIndex: node.data?.isFolder ? 0 : 10,
    }
  })
  console.log('STYLED NODES:', styledNodes)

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
          <Controls />
        </ReactFlow>
      </div>
    </div>
  )
}