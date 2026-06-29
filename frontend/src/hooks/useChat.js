import { useState, useCallback, useRef, useEffect } from 'react'

const CACHE_STORAGE_KEY = 'repo-visualiser-chat-cache'

function loadCacheFromStorage() {
  try {
    const raw = sessionStorage.getItem(CACHE_STORAGE_KEY)
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}

function saveCacheToStorage(cache) {
  try {
    sessionStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(cache))
  } catch {
    // sessionStorage full or unavailable - chat still works in-memory, just won't survive reload
  }
}

export function useChat() {
  // cache: { [filePath]: messages[] } — persists across re-renders AND page
  // reloads (via sessionStorage), so switching files or reloading never
  // loses earlier conversation or re-spends tokens on the same summary
  const cacheRef = useRef(loadCacheFromStorage())
  const activeFileRef = useRef(null)

  const [messages, setMessages] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const API_BASE = 'http://127.0.0.1:8000'

  function persistCache() {
    saveCacheToStorage(cacheRef.current)
  }

  async function callChatAPI({ question, codebasePath, selectedFile, history, relatedFiles, isIsolated }) {
    const response = await fetch(`${API_BASE}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question,
        codebase_path: codebasePath || '',
        selected_file: selectedFile || '',
        history: history || [],
        related_files: relatedFiles || [],
        is_isolated: !!isIsolated,
      })
    })
    if (!response.ok) throw new Error('Chat request failed')
    const data = await response.json()
    return data.reply || JSON.stringify(data)
  }

  // Called when a node is clicked. relatedFiles/isIsolated come from the
  // graph's actual edges (computed by the caller from edge data) so the AI
  // knows real connections instead of guessing.
  const openFile = useCallback(async (filePath, codebasePath, relatedFiles = [], isIsolated = false) => {
    activeFileRef.current = filePath
    setError(null)

    if (cacheRef.current[filePath]) {
      setMessages(cacheRef.current[filePath])
      return
    }

    const initialQuestion = 'Explain what this file does in 3 simple sentences.'
    const userMsg = { role: 'user', content: initialQuestion }
    setMessages([userMsg])
    setLoading(true)

    try {
      const reply = await callChatAPI({
        question: initialQuestion,
        codebasePath,
        selectedFile: filePath,
        history: [],   // first message - no history yet
        relatedFiles,
        isIsolated,
      })
      const aiMsg = { role: 'assistant', content: reply }
      const newThread = [userMsg, aiMsg]
      cacheRef.current[filePath] = newThread
      persistCache()

      if (activeFileRef.current === filePath) {
        setMessages(newThread)
      }
    } catch (err) {
      console.error('Initial summary failed:', err)
      setError('Could not get a response')
    } finally {
      setLoading(false)
    }
  }, [])

  // Follow-up chat. Sends prior messages as `history` so the model "remembers"
  // the file via conversation context instead of us resending its full content.
  const sendMessage = useCallback(async (question, codebasePath, selectedFile, relatedFiles = [], isIsolated = false) => {
    if (!question.trim()) return

    const userMsg = { role: 'user', content: question }
    let historyForRequest = []

    setMessages(prev => {
      historyForRequest = prev   // history = everything before this new message
      const updated = [...prev, userMsg]
      if (selectedFile) {
        cacheRef.current[selectedFile] = updated
        persistCache()
      }
      return updated
    })
    setLoading(true)
    setError(null)

    try {
      const reply = await callChatAPI({
        question,
        codebasePath,
        selectedFile,
        history: historyForRequest,
        relatedFiles,
        isIsolated,
      })
      const aiMsg = { role: 'assistant', content: reply }
      setMessages(prev => {
        const updated = [...prev, aiMsg]
        if (selectedFile) {
          cacheRef.current[selectedFile] = updated
          persistCache()
        }
        return updated
      })
    } catch (err) {
      console.error('Chat failed:', err)
      setError('Could not get a response')
    } finally {
      setLoading(false)
    }
  }, [])

  // Clears only the currently visible thread (UI reset), not the whole cache —
  // so other files' cached conversations stay intact.
  const clearChat = useCallback(() => {
    setMessages([])
    setError(null)
  }, [])

  return { messages, loading, error, sendMessage, clearChat, openFile }
}