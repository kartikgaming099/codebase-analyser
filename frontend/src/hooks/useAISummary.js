import { useState } from 'react'

export function useAISummary() {
  const [summary, setSummary] = useState(null)
  const [loadingSummary, setLoadingSummary] = useState(false)
  const [summaryError, setSummaryError] = useState(null)

  async function fetchSummary(filepath) {
    setLoadingSummary(true)
    setSummaryError(null)
    setSummary(null)

    try {
      const response = await fetch('http://127.0.0.1:8000/api/summarise', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filepath })
      })

      if (!response.ok) throw new Error('Request failed')

      const data = await response.json()
      setSummary(data.summary)
    } catch (err) {
      setSummaryError('Could not get AI summary')
    } finally {
      setLoadingSummary(false)
    }
  }

  return { summary, loadingSummary, summaryError, fetchSummary }
}