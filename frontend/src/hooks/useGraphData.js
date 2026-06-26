import { useState, useCallback, useEffect } from 'react'
import { applyLayout } from '../utils/layoutGraph'

function flattenRootWrapper(nodes) {
  const rootFolders = nodes.filter(n => n.data?.isFolder && !n.parentId)
  if (rootFolders.length !== 1) return nodes
  const wrapper = rootFolders[0]
  return nodes
    .filter(n => n.id !== wrapper.id)
    .map(n => n.parentId === wrapper.id ? { ...n, parentId: undefined } : n)
}

const STORAGE_KEY = 'repo-visualiser-last-url'

export function useGraphData() {
  const [nodes, setNodes] = useState([])
  const [edges, setEdges] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [hasSearched, setHasSearched] = useState(false)
  const [currentPath, setCurrentPath] = useState(() => {
  return sessionStorage.getItem('repo-visualiser-last-url') || ''
})

  const loadGraph = useCallback(async (target, persist = true) => {
    if (!target) return

    setCurrentPath(target)
    setLoading(true)
    setError(null)
    setHasSearched(true)

try {
  const response = await fetch('http://127.0.0.1:8000/api/graph', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: target })
  })
  const data = await response.json()

  // defer heavy layout work so browser can paint loading state first
  setTimeout(() => {
    try {
      const cleaned = flattenRootWrapper(data.nodes)
      const laidOutNodes = applyLayout(cleaned, data.edges)
      setNodes(laidOutNodes)
      setEdges(data.edges)
      if (persist) {
        sessionStorage.setItem(STORAGE_KEY, target)
      }
    } catch (err) {
      console.error('Layout failed:', err)
      setError('Could not layout graph data')
    } finally {
      setLoading(false)
    }
  }, 0)

} catch (err) {
  console.error('Graph load failed:', err)
  setError('Could not load graph data')
  setLoading(false)
}
  }, [])

  // on first mount, check if there's a saved URL and auto-load it
  useEffect(() => {
    const savedUrl = sessionStorage.getItem(STORAGE_KEY)
    if (savedUrl) {
      loadGraph(savedUrl, false)  // false = don't re-save, it's already saved
    }
  }, [loadGraph])

  return { nodes, edges, loading, error, loadGraph, hasSearched, currentPath }
}