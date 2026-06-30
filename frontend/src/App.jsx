import ReactFlow, { MarkerType, Background, Controls, ControlButton, BackgroundVariant, MiniMap, ReactFlowProvider, useReactFlow, useEdgesState, useNodesState } from 'reactflow'
import 'reactflow/dist/style.css'
import { useGraphData } from './hooks/useGraphData'
import react, { useState, useEffect, useRef, useMemo, useCallback, memo } from 'react'
import SidePanel from './components/SidePanel'
import SearchBar from './components/SearchBar'
import FileNode from './components/FileNode'
import FolderNode from './components/FolderNode'
import WelcomeScreen from './components/WelcomeScreen'
import LocalFolderButton from './components/LocalFolderButton'

const nodeTypes = {
  fileNode: FileNode,
  folderNode: FolderNode,
}
const edgeTypes = {}
const EDGE_VISIBILITY_THRESHOLD = 1500

// outside GraphCanvas, at module level
const MINIMAP_COLORS = {
  py: '#3572A5',
  js: '#f1e05a',
  jsx: '#61dafb',
  ts: '#3178c6',
  tsx: '#3178c6',
  css: '#563d7c',
  scss: '#c6538c',
  html: '#e34c26',
  json: '#cbcb41',
  md: '#aaaaaa',
  svg: '#ffb13b',
  png: '#a0a0a0',
  jpg: '#a0a0a0',
  txt: '#8b949e',
  yml: '#cb171e',
  yaml: '#cb171e',
  sh: '#4eaa25',
  go: '#00ADD8',
  rs: '#ce412b',
  java: '#b07219',
  rb: '#701516',
  php: '#4f5d95',
}

function getNodeColor(node) {
  if (node.data?.isFolder) return '#0077d846'  // yellow for folders
  const label = node.data?.label || ''
  const parts = label.split('.')
  const ext = parts.length > 1 ? parts.pop() : ''
  return MINIMAP_COLORS[ext] || '#8b949e'  // grey as default for unknown extensions
}

const GraphCanvas = memo(function GraphCanvas({ styledNodes, styledEdges, onNodeClick, showEdges }) {
  const { fitView } = useReactFlow()
  const rfRef = useRef(null)

  // useNodesState lets React Flow track drag positions internally
  const [nodes, setNodes, onNodesChange] = useNodesState(styledNodes)
  const [edges, setEdges, onEdgesChange] = useEdgesState(styledEdges)
  const [isDraggable, setIsDraggable] = useState(false)  // ← false = locked by default
  const historyRef = useRef([])
  const futureRef = useRef([])
  const nodesRef = useRef(nodes)
  const MAX_HISTORY = 50

  // keep nodesRef always current
  useEffect(() => {
    nodesRef.current = nodes
  }, [nodes])

  function snapshotPositions(currentNodes) {
    return currentNodes
      .map(n => ({ id: n.id, position: { ...n.position } }))
  }

  function applySnapshot(snapshot, currentNodes) {
    const posMap = {}
    snapshot.forEach(s => { posMap[s.id] = s.position })
    return currentNodes.map(n =>
      posMap[n.id] ? { ...n, position: posMap[n.id] } : n
    )
  }

  const handleUndo = useCallback(() => {
    if (historyRef.current.length === 0) return
    const currentNodes = nodesRef.current
    const prev = historyRef.current.pop()
    futureRef.current.push(snapshotPositions(currentNodes))
    setNodes(applySnapshot(prev, currentNodes))
  }, [setNodes])

  const handleRedo = useCallback(() => {
    if (futureRef.current.length === 0) return
    const currentNodes = nodesRef.current
    const next = futureRef.current.pop()
    historyRef.current.push(snapshotPositions(currentNodes))
    setNodes(applySnapshot(next, currentNodes))
  }, [setNodes])

  function handleNodeDragStop(_event, _node) { }

  function handleNodeDragStart(_event, _node) {
    historyRef.current.push(snapshotPositions(nodesRef.current))
    if (historyRef.current.length > MAX_HISTORY) {
      historyRef.current.shift()
    }
    futureRef.current = []
  }

  // keyboard shortcuts — stable because handleUndo/handleRedo are useCallback
  useEffect(() => {
    function handleKeyDown(e) {
      if (e.ctrlKey && e.key === 'z' && !e.shiftKey) {
        e.preventDefault()
        handleUndo()
      }
      if ((e.ctrlKey && e.key === 'y') || (e.ctrlKey && e.shiftKey && e.key === 'z')) {
        e.preventDefault()
        handleRedo()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [handleUndo, handleRedo])

  // sync when new data loads (new repo search)
  useEffect(() => {
    setNodes(styledNodes)
  }, [styledNodes, setNodes])

  useEffect(() => {
    setEdges(styledEdges)
  }, [styledEdges, setEdges])

  useEffect(() => {
    const container = rfRef.current
    if (!container) return

    container.querySelectorAll('.react-flow__edge').forEach(edgeEl => {
      edgeEl.style.opacity = showEdges ? '' : '0'
      edgeEl.style.pointerEvents = showEdges ? '' : 'none'
    })
  }, [showEdges])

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
        edgeEl.style.opacity = '1'         // ← always show connected edges
        edgeEl.style.pointerEvents = ''    // ← re-enable pointer events
      } else {
        edgeEl.classList.remove('edge-highlighted')
        edgeEl.classList.add('edge-dimmed')
        // if edges are globally off, keep unconnected ones hidden
        if (!showEdges) {
          edgeEl.style.opacity = '0'
        }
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
      // restore based on current showEdges state
      edgeEl.style.opacity = showEdges ? '' : '0'
      edgeEl.style.pointerEvents = showEdges ? '' : 'none'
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
        nodesDraggable={isDraggable}
        elementsSelectable={isDraggable}
        selectNodesOnDrag={false}
        onNodeDragStart={handleNodeDragStart}
        onNodeDragStop={handleNodeDragStop}
        minZoom={0.1}
        maxZoom={2}
      >
        <Background variant={BackgroundVariant.Dots} gap={24} size={1.5} color="#2a2a2a" />
        <Controls showInteractive={false}>
          <ControlButton
            onClick={() => setIsDraggable(prev => !prev)}
            title={isDraggable ? 'Lock canvas' : 'Unlock canvas'}
            style={{
              background: isDraggable ? 'rgba(88,166,255,0.15)' : 'transparent',
            }}
          >
            <i
              className={isDraggable ? 'ti ti-lock-open' : 'ti ti-lock'}
              style={{ fontSize: '14px', color: isDraggable ? '#58a6ff' : '#8b949e' }}
              aria-hidden="true"
            />
          </ControlButton>

          <ControlButton
            onClick={handleUndo}
            title="Undo (Ctrl+Z)"
          >
            <i className="ti ti-arrow-back-up" style={{ fontSize: '14px' }} aria-hidden="true" />
          </ControlButton>

          <ControlButton
            onClick={handleRedo}
            title="Redo (Ctrl+Y)"
          >
            <i className="ti ti-arrow-forward-up" style={{ fontSize: '14px' }} aria-hidden="true" />
          </ControlButton>
        </Controls>
        {/* {styledNodes.length < 100 && ( */}
        <MiniMap
          nodeColor={getNodeColor}
          nodeStrokeColor={(node) => {
            if (node.data?.isFolder) return 'transparent'
            return 'transparent'
          }}
          nodeStrokeWidth={0}
          style={{ background: '#1a1a1a', border: '1px solid #333' }}
          maskColor="rgba(0,0,0,0.4)"
        />
        {/* ) */}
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
  const [selectedFile, setSelectedFile] = useState(null)
  const [codebasePath, setCodebasePath] = useState('')
  const [repoName, setRepoName] = useState('repo visualiser')
  const [showEdges, setShowEdges] = useState(true)

  useEffect(() => {
    if (currentPath) setCodebasePath(currentPath)
  }, [currentPath])

  useEffect(() => {
    const savedName = sessionStorage.getItem('repo-visualiser-last-name')
    if (savedName) {
      setRepoName(savedName)
    }
  }, [])

  function handleSearch(url) {
    const parts = url.replace(/\/$/, '').split('/')
    const name = parts[parts.length - 1] || url
    setRepoName(name)
    sessionStorage.setItem('repo-visualiser-last-name', name)
    setCodebasePath(url)
    loadGraph(url)
  }


  const handleNodeClick = useCallback((_event, node) => {
    if (node.data?.isFolder) return
    setSelectedFile(node.id)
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
        opacity: showByDefault ? (isCrossFolder ? 0.9 : 0.85) : 0,
      },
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
        edges={edges}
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
          maxWidth: 'calc(100vw - 32px)',  // ← prevent overflow
        }}>
          <SearchBar onSearch={handleSearch} />

          <LocalFolderButton
            onGraphReady={(path, name) => {
              setRepoName(name || 'local folder')
              sessionStorage.setItem('repo-visualiser-last-name', name || 'local folder')
              setCodebasePath(path)
              loadGraph(path)
            }}
          />

          <button onClick={() => {
            sessionStorage.removeItem('repo-visualiser-last-url')
            sessionStorage.removeItem('repo-visualiser-last-name')
            window.location.reload()
          }} style={{
            fontSize: '11px',
            padding: '4px 10px',
            borderRadius: '6px',
            border: '1px solid #30363d',
            background: '#21262d',
            color: '#e6e8e9',
            cursor: 'pointer',
            fontFamily: 'monospace',
            height: '34px',
            flexShrink: 0,
          }}>
            Clear
          </button>

          <button
            onClick={() => setShowEdges(prev => !prev)}
            title={showEdges ? 'Hide edges' : 'Show edges'}
            style={{
              height: '34px',
              padding: '0 12px',
              borderRadius: '6px',
              border: '1px solid #30363d',
              background: showEdges ? '#1f3a5f' : 'transparent',
              color: showEdges ? '#58a6ff' : '#8b949e',
              cursor: 'pointer',
              fontFamily: 'monospace',
              fontSize: '12px',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              transition: 'all 0.15s ease',
              flexShrink: 0,
            }}
          >
            <i className="ti ti-git-merge" style={{ fontSize: '14px' }} aria-hidden="true" />
            {showEdges ? 'Edges On' : 'Edges Off'}
          </button>

          {hasSearched && repoName && (
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '0 12px',
              height: '34px',
              borderRadius: '6px',
              border: '1px solid #30363d',
              background: '#161b22',
              flexShrink: 0,
              zIndex: 25,        // ← higher than other toolbar items
            }}>
              <i
                className="ti ti-git-branch"
                style={{ color: '#58a6ff', fontSize: '14px' }}
                aria-hidden="true"
              />
              <span style={{
                color: '#e6edf3',
                fontSize: '13px',
                fontFamily: 'ui-monospace, monospace',
                fontWeight: 500,
                maxWidth: '160px',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}>
                {repoName}
              </span>
              <span style={{
                fontSize: '11px',
                padding: '2px 6px',
                borderRadius: '4px',
                background: 'rgba(88,166,255,0.1)',
                color: '#58a6ff',
                border: '1px solid rgba(88,166,255,0.2)',
                fontFamily: 'monospace',
                flexShrink: 0,
              }}>
                {nodes.length} files
              </span>
            </div>
          )}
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
              showEdges={showEdges}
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