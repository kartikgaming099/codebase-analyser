import { useState, useEffect } from 'react'
import mockData from '../mockData.json'

const USE_MOCK = false

export function useGraphData() {
  const [nodes, setNodes] = useState([])
  const [edges, setEdges] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    async function loadData() {
      try {
        if (USE_MOCK) {
          setNodes(mockData.nodes)
          setEdges(mockData.edges)
        } else {
          const response = await fetch('http://localhost:8000/api/graph', {
            method: 'POST' ,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: '.' })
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
    }

loadData()
  }, [])

return { nodes, edges, loading, error }
}