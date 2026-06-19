import { useState, useEffect, useCallback } from 'react'
import mockData from '../mockData.json'
import { applyLayout } from '../utils/layoutGraph'

const USE_MOCK = false

function flattenRootWrapper(nodes) {
  const rootFolders = nodes.filter(n => n.data?.isFolder && !n.parentId)

  if (rootFolders.length !== 1) return nodes

  const wrapper = rootFolders[0]

  return nodes
    .filter(n => n.id !== wrapper.id)
    .map(n => n.parentId === wrapper.id ? { ...n, parentId: undefined } : n)
}

export function useGraphData() {
  const [nodes, setNodes] = useState([])
  const [edges, setEdges] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const loadGraph = useCallback(async (target = '.') => {
    setLoading(true)
    setError(null)
    try {
      if (USE_MOCK) {
        setNodes(mockData.nodes)
        setEdges(mockData.edges)
        const laid = applyLayout(mockData.nodes, mockData.edges)
        setNodes(laid)
        setEdges(mockData.edges)
      } else {
        const response = await fetch('http://127.0.0.1:8000/api/graph', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: target })  // ← reuse 'path' field, friend decides if it's also used for URLs
        })
        const data = await response.json()
        const cleaned = flattenRootWrapper(data.nodes)
        const laidOutNodes = applyLayout(cleaned, data.edges)
        setNodes(laidOutNodes)
        setEdges(data.edges)
      }
    } catch (err) {
      console.error('Graph load failed:', err)
      setError('Could not load graph data')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadGraph()  // load default on first render
  }, [loadGraph])

  return { nodes, edges, loading, error, loadGraph }
}