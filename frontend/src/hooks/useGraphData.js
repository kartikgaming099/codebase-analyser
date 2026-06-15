import { useState, useEffect, useCallback } from 'react'
import mockData from '../mockData.json'

const USE_MOCK = true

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
      } else {
        const response = await fetch('http://127.0.0.1:8000/api/graph', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: target })  // ← reuse 'path' field, friend decides if it's also used for URLs
        })
        const data = await response.json()
        setNodes(data.nodes)
        setEdges(data.edges)
      }
    } catch (err) {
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