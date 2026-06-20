import ReactFlow, { MarkerType, Background, Controls, BackgroundVariant, MiniMap, ReactFlowProvider, useReactFlow } from 'reactflow'
import 'reactflow/dist/style.css'
import { useGraphData } from './hooks/useGraphData'
import { useState, useEffect } from 'react'
import { useAISummary } from './hooks/useAISummary'
import SidePanel from './components/SidePanel'
import SearchBar from './components/SearchBar'
import FileNode from './components/FileNode'
import FolderNode from './components/FolderNode'
import WelcomeScreen from './components/WelcomeScreen'

const nodeTypes = {
  fileNode: FileNode,
  folderNode: FolderNode,
}
const edgeTypes = {}

function GraphCanvas({ styledNodes, styledEdges, onNodeClick, onPaneClick }) {
  const { fitView } = useReactFlow()

  useEffect(() => {
    if (styledNodes.length > 0) {
      const timer = setTimeout(() => {
        fitView({ padding: 0.08, minZoom: 0.5, maxZoom: 0.6, duration: 400 })
      }, 50)
      return () => clearTimeout(timer)
    }
  }, [styledNodes, fitView])

  return (
    <ReactFlow
      nodes={styledNodes}
      edges={styledEdges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      onPaneClick={onPaneClick}
      onNodeClick={onNodeClick}
      minZoom={0.1}
      maxZoom={2}
    >
      <Background variant={BackgroundVariant.Dots} gap={24} size={1.5} color="#2a2a2a" />
      <Controls />
      <MiniMap
        nodeColor={(node) => {
          const ext = node.data?.label?.split('.').pop()
          const colors = { py: '#3572A5', js: '#f1e05a', jsx: '#61dafb', ts: '#3178c6' }
          return colors[ext] || '#569cd6'
        }}
        style={{ background: '#1a1a1a', border: '1px solid #333' }}
        maskColor="rgba(0,0,0,0.4)"
      />
    </ReactFlow>
  )
}

export default function App() {
  const { nodes, edges, loading, error, loadGraph, hasSearched } = useGraphData()
  const { summary, loadingSummary, summaryError, fetchSummary } = useAISummary()
  const [selectedFile, setSelectedFile] = useState(null)
  const [repoName, setRepoName] = useState('repo visualiser')

  useEffect(() => {
    const savedUrl = localStorage.getItem('repo-visualiser-last-url')
    if (savedUrl) {
      const parts = savedUrl.replace(/\/$/, '').split('/')
      const name = parts[parts.length - 1] || savedUrl
      setRepoName(name)
    }
  }, [])
  function handleSearch(url) {
    const parts = url.replace(/\/$/, '').split('/')
    const name = parts[parts.length - 1] || url
    setRepoName(name)
    loadGraph(url)
  }

  function getParentFolder(filePath) {
    const parts = filePath.split('/')
    return parts.slice(0, -1).join('/')
  }

  const [focusedNode, setFocusedNode] = useState(null)

  function handleNodeClick(_event, node) {
    setSelectedFile(node.id)
    fetchSummary(node.id)
    setFocusedNode(node.id)
  }

  function handlePaneClick() {
    setFocusedNode(null)   // clicking empty canvas clears focus
  }

  if (loading) return <div>Loading graph...</div>
  if (error) return <div>Error: {error}</div>

  const styledEdges = edges.map((edge) => {
    const sourceParent = getParentFolder(edge.source)
    const targetParent = getParentFolder(edge.target)
    const isCrossFolder = sourceParent !== targetParent

    const isConnectedToFocus = focusedNode
      ? edge.source === focusedNode || edge.target === focusedNode
      : null

    const baseOpacity = isCrossFolder ? 0.5 : 0.25
    const dimmedOpacity = 0.06
    const highlightOpacity = 1

    let opacity = baseOpacity
    if (focusedNode) {
      opacity = isConnectedToFocus ? highlightOpacity : dimmedOpacity
    }

    return {
      ...edge,
      source: edge.target,
      target: edge.source,
      type: 'default',
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color: isCrossFolder ? '#f0883e' : '#569cd6',
      },
      style: {
        stroke: isCrossFolder ? '#f0883e' : '#569cd6',
        strokeWidth: isConnectedToFocus ? 2.5 : (isCrossFolder ? 1.5 : 1),
        opacity,
        transition: 'opacity 0.2s ease, stroke-width 0.2s ease',
      },
      zIndex: isConnectedToFocus ? 2000 : (isCrossFolder ? 1000 : 1),
    }
  })

  const styledNodes = nodes.map(node => {
    const isConnectedToFocus = focusedNode
      ? edges.some(e =>
        (e.source === focusedNode && e.target === node.id) ||
        (e.target === focusedNode && e.source === node.id) ||
        node.id === focusedNode
      )
      : true
    return {
      ...node,
      type: node.data?.isFolder ? 'folderNode' : 'fileNode',
      data: {
        ...node.data,
        isRootFile: !node.data?.isFolder && !node.parentId,
        dimmed: focusedNode && !isConnectedToFocus && !node.data?.isFolder,
      },
      zIndex: node.data?.isFolder ? 0 : 3000,
    }
  })
  console.log('DEBUG:', { hasSearched, loading, error, nodeCount: nodes.length, styledNodeCount: styledNodes.length })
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

        <div style={{
          position: 'absolute',
          top: 16,
          left: 16,
          zIndex: 20,
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          flexWrap: 'nowrap',
        }}>
          <SearchBar onSearch={handleSearch} />

          <button
            onClick={() => {
              localStorage.removeItem('repo-visualiser-last-url')
              window.location.reload()
            }}
            style={{
              fontSize: '11px',
              padding: '4px 10px',
              borderRadius: '6px',
              border: '1px solid #30363d',
              background: '#21262d',
              color: '#e6e8e9',
              cursor: 'pointer',
              fontFamily: 'monospace',
              height: '34px',
            }}
          >
            Clear
          </button>
        </div>

        {!hasSearched && !loading && (
          <div style={{
            position: 'absolute',
            top: 0, left: 0, right: 0, bottom: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '12px',
            fontFamily: 'ui-monospace, monospace',
          }}>
            <i className="ti ti-git-branch" style={{ fontSize: '40px', color: '#30363d' }} aria-hidden="true" />
            <p style={{ color: '#8b949e', fontSize: '14px' }}>
              Paste a GitHub repository URL above to visualize its structure
            </p>
          </div>
        )}

        {loading && (
          <div style={{
            position: 'absolute',
            top: 0, left: 0, right: 0, bottom: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#8b949e',
            fontFamily: 'monospace',
          }}>
            Analyzing repository...
          </div>
        )}

        {hasSearched && !loading && error && (
          <div style={{
            position: 'absolute',
            top: 0, left: 0, right: 0, bottom: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#e05252',
            fontFamily: 'monospace',
          }}>
            Error: {error}
          </div>
        )}

        {hasSearched && !loading && !error && nodes.length > 0 && (
          <ReactFlowProvider>
            <GraphCanvas
              styledNodes={styledNodes}
              styledEdges={styledEdges}
              onNodeClick={handleNodeClick}
              onPaneClick={handlePaneClick}
            />
          </ReactFlowProvider>
        )}

        {hasSearched && !loading && !error && nodes.length === 0 && (
          <div style={{
            position: 'absolute',
            top: 0, left: 0, right: 0, bottom: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#8b949e',
            fontFamily: 'monospace',
          }}>
            No files found in this repository.
          </div>
        )}

      </div>
    </div>
  )
}