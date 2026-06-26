import { useState, useCallback } from 'react'

export function useChat() {
  const [messages, setMessages] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const sendMessage = useCallback(async (question, codebasePath, selectedFile) => {
    if (!question.trim()) return

    // add user message immediately
    const userMsg = { role: 'user', content: question }
    setMessages(prev => [...prev, userMsg])
    setLoading(true)
    setError(null)

    try {
      const response = await fetch('http://127.0.0.1:8000/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question,
          codebase_path: codebasePath || '',
          selected_file: selectedFile || '',
        })
      })

      if (!response.ok) throw new Error('Chat request failed')

      const data = await response.json()
      const aiMsg = {
        role: 'assistant',
        content: data.reply || JSON.stringify(data)
      }
      setMessages(prev => [...prev, aiMsg])
    } catch (err) {
      console.error('Chat failed:', err)
      setError('Could not get a response')
    } finally {
      setLoading(false)
    }
  }, [])

  const clearChat = useCallback(() => {
    setMessages([])
    setError(null)
  }, [])

  return { messages, loading, error, sendMessage, clearChat }
}