import ReactFlow, { MarkerType, Background, Controls, BackgroundVariant, MiniMap, ReactFlowProvider, useReactFlow, useEdgesState, useNodesState } from 'reactflow'
import 'reactflow/dist/style.css'
import { useGraphData } from './hooks/useGraphData'
import react, { useState, useEffect, useRef, useMemo, useCallback, memo } from 'react'
// import { useAISummary } from './hooks/useAISummary'
import SidePanel from './components/SidePanel'
import SearchBar from './components/SearchBar'
import FileNode from './components/FileNode'
import FolderNode from './components/FolderNode'
import WelcomeScreen from './components/WelcomeScreen'
import LocalFolderButton from './components/LocalFolderButton'
// import { useChat } from './hooks/useChat'

const nodeTypes = {
  fileNode: FileNode,
  folderNode: FolderNode,
}
const edgeTypes = {}
const EDGE_VISIBILITY_THRESHOLD = 1500

// outside GraphCanvas, at module level
const MINIMAP_COLORS = {
  py: '#3572A5', js: '#f1e05a',
  jsx: '#61dafb', ts: '#3178c6'
}

function getNodeColor(node) {
  const ext = node.data?.label?.split('.').pop()
  return MINIMAP_COLORS[ext] || '#569cd6'
}

const GraphCanvas = memo(function GraphCanvas({ styledNodes, styledEdges, onNodeClick }) {
  const { fitView } = useReactFlow()
  const rfRef = useRef(null)

  // useNodesState lets React Flow track drag positions internally
  const [nodes, setNodes, onNodesChange] = useNodesState(styledNodes)
  const [edges, , onEdgesChange] = useEdgesState(styledEdges)

  // sync when new data loads (new repo search)
  useEffect(() => {
    setNodes(styledNodes)
  }, [styledNodes, setNodes])

  useEffect(() => {
    if (nodes.length > 0) {
      const timer = setTimeout(() => {
        fitView({ padding: 0.08, minZoom: 0.5, maxZoom: 1.1, duration: 400 })
      }, 50)
      return () => clearTimeout(timer)
    }
  }, [styledNodes.length, fitView])

  // adjacency map — unchanged from Fix 1
  const edgeMapRef = useRef({})
  const adjacencyRef = useRef({})

  useEffect(() => {
    const edgeMap = {}
    const adjacency = {}

    styledEdges.forEach(edge => {
      edgeMap[edge.id] = edge
      const ids = [
        edge.source, edge.target,
        edge.originalSource, edge.originalTarget,
      ].filter(Boolean)

      ids.forEach(nodeId => {
        if (!adjacency[nodeId]) adjacency[nodeId] = new Set()
        ids.forEach(otherId => {
          if (otherId !== nodeId) adjacency[nodeId].add(otherId)
        })
      })
    })

    edgeMapRef.current = edgeMap
    adjacencyRef.current = adjacency
  }, [styledEdges])

  function handleMouseEnter(_event, node) {
    if (node.data?.isFolder) return
    const container = rfRef.current
    if (!container) return
    const nodeId = node.id
    const connectedNodes = adjacencyRef.current[nodeId] || new Set()
    const edgeMap = edgeMapRef.current

    container.querySelectorAll('.react-flow__edge').forEach(edgeEl => {
      const testId = edgeEl.getAttribute('data-testid') || ''
      const edgeId = testId.replace('rf__edge-', '')
      const edge = edgeMap[edgeId]

      if (!edge) {
        edgeEl.classList.add('edge-dimmed')
        edgeEl.classList.remove('edge-highlighted')
        return
      }

      const connected =
        edge.source === nodeId || edge.target === nodeId ||
        edge.originalSource === nodeId || edge.originalTarget === nodeId

      if (connected) {
        edgeEl.classList.remove('edge-dimmed')
        edgeEl.classList.add('edge-highlighted')
      } else {
        edgeEl.classList.remove('edge-highlighted')
        edgeEl.classList.add('edge-dimmed')
      }
    })

    container.querySelectorAll('.react-flow__node-fileNode').forEach(nodeEl => {
      const testId = nodeEl.getAttribute('data-testid') || ''
      const nId = testId.replace('rf__node-', '')
      if (!nId) return
      nodeEl.style.opacity = (nId === nodeId || connectedNodes.has(nId)) ? '1' : '0.25'
    })
  }

  function handleMouseLeave() {
    const container = rfRef.current
    if (!container) return

    container.querySelectorAll('.react-flow__edge').forEach(edgeEl => {
      edgeEl.classList.remove('edge-dimmed', 'edge-highlighted')
    })

    container.querySelectorAll('.react-flow__node-fileNode').forEach(nodeEl => {
      nodeEl.style.opacity = '1'
    })
  }

  return (
    <div ref={rfRef} style={{ width: '100%', height: '100%' }}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodeClick={onNodeClick}
        onNodeMouseEnter={handleMouseEnter}
        onNodeMouseLeave={handleMouseLeave}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        elevateEdgesOnSelect={true}
        elevateNodesOnSelect={false}
        onlyRenderVisibleElements={true}
        nodesDraggable={true}
        selectNodesOnDrag={false}
        minZoom={0.1}
        maxZoom={2}
      >
        <Background variant={BackgroundVariant.Dots} gap={24} size={1.5} color="#2a2a2a" />
        <Controls />
        {styledNodes.length < 100 && (
          <MiniMap
            nodeColor={getNodeColor}
            style={{ background: '#1a1a1a', border: '1px solid #333' }}
            maskColor="rgba(0,0,0,0.4)"
          />
        )}
      </ReactFlow>
    </div>
  )
})

function getParentFolder(filePath) {
  const parts = filePath.split('/')
  return parts.slice(0, -1).join('/')
}


export default function App() {
  const { nodes, edges, loading, error, loadGraph, hasSearched, currentPath } = useGraphData()
  // const { summary, loadingSummary, summaryError, fetchSummary } = useAISummary()
  const [selectedFile, setSelectedFile] = useState(null)
  const [codebasePath, setCodebasePath] = useState('')
  const [repoName, setRepoName] = useState('repo visualiser')

  useEffect(() => {
    if (currentPath) setCodebasePath(currentPath)
  }, [currentPath])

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
    setCodebasePath(url)
    loadGraph(url)
  }

  // function getParentFolder(filePath) {
  //   const parts = filePath.split('/')
  //   return parts.slice(0, -1).join('/')
  // }

  // const [hoveredNode, setHoveredNode] = useState(null)

  const handleNodeClick = useCallback((_event, node) => {
    if (node.data?.isFolder) return
    setSelectedFile(node.id)
    // fetchSummary(node.id)
  }, [])

  const styledEdges = useMemo(() => edges.map((edge) => {
    const sourceParent = getParentFolder(edge.source)
    const targetParent = getParentFolder(edge.target)
    const isCrossFolder = sourceParent !== targetParent
    const showByDefault = edges.length <= EDGE_VISIBILITY_THRESHOLD

    return {
      ...edge,
      originalSource: edge.source,   // ← save original before swap
      originalTarget: edge.target,   // ← save original before swap
      source: edge.target,           // swap for arrow direction
      target: edge.source,
      type: 'default',
      zIndex: isCrossFolder ? 1000 : 10,
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color: isCrossFolder ? '#f0883e' : '#79c0ff',
      },
      style: {
        stroke: isCrossFolder ? '#f0883e' : '#79c0ff',
        strokeWidth: isCrossFolder ? 2.5 : 2,
        opacity: showByDefault ? (isCrossFolder ? 0.9 : 0.85) : 0
      },
      // zIndex: isCrossFolder ? 10000 : 1,
    }
  }), [edges])



  const styledNodes = useMemo(() => nodes.map(node => ({
    ...node,
    type: node.data?.isFolder ? 'folderNode' : 'fileNode',
    interactionWidth: node.data?.isFolder ? 0 : undefined,
    data: {
      ...node.data,
      isRootFile: !node.data?.isFolder && !node.parentId,
    },
    zIndex: node.data?.isFolder ? 0 : 3000,
  })), [nodes])
  // console.log('DEBUG:', { hasSearched, loading, error, nodeCount: nodes.length, styledNodeCount: styledNodes.length })
  return (
    <div style={{
      position: 'relative',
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
        codebasePath={codebasePath}
        // summary={summary}
        // loading={loadingSummary}
        // error={summaryError}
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

          <LocalFolderButton
            onGraphReady={(path) => {
              // extract a display name from the path
              const parts = path.replace(/\\/g, '/').split('/')
              const name = parts[parts.length - 1] || 'local folder'
              setRepoName(name)
              setCodebasePath(path)
              loadGraph(path)
            }}
          />

          <button
            onClick={() => {
              sessionStorage.removeItem('repo-visualiser-last-url')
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
            // onPaneClick={handlePaneClick}
            // onNodeMouseEnter={(_event, node) => setHoveredNode(node.id)}
            // onNodeMouseLeave={() => (null)}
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