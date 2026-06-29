import { useState, useEffect, useRef, useCallback } from 'react'
import { useChat } from '../hooks/useChat'

function getRelatedFiles(filePath, edges) {
  const related = new Set()
  edges.forEach(e => {
    if (e.originalSource === filePath) related.add(e.originalTarget)
    if (e.originalTarget === filePath) related.add(e.originalSource)
  })
  return Array.from(related)
}

export default function SidePanel({ selectedFile, codebasePath, edges = [], onClose }) {
  const { messages, loading, error, sendMessage, clearChat, openFile } = useChat()
  const [input, setInput] = useState('')
  const [width, setWidth] = useState(320)
  const [isResizing, setIsResizing] = useState(false)
  const messagesEndRef = useRef(null)
  const startX = useRef(0)
  const startWidth = useRef(0)
  const [isMaximized, setIsMaximized] = useState(false)
  const prevWidth = useRef(320)

  // drag-to-resize logic
  const handleMouseDown = useCallback((e) => {
    setIsResizing(true)
    startX.current = e.clientX
    startWidth.current = width
    e.preventDefault()
  }, [width])

  useEffect(() => {
    if (!isResizing) return

    function onMouseMove(e) {
      const delta = e.clientX - startX.current
      const newWidth = Math.min(
        window.innerWidth - 20,   // ← nearly fullscreen
        Math.max(260, startWidth.current + delta)
      )
      setWidth(newWidth)
    }

    function onMouseUp() {
      setIsResizing(false)
    }

    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mouseup', onMouseUp)

    return () => {
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('mouseup', onMouseUp)
    }
  }, [isResizing])

  function toggleMaximize() {
    if (isMaximized) {
      setWidth(prevWidth.current)
      setIsMaximized(false)
    } else {
      prevWidth.current = width
      setWidth(window.innerWidth - 20)
      setIsMaximized(true)
    }
  }

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  // Opens (or restores from cache) the chat thread for the newly selected file.
  // related files / isolation are computed from the graph's actual edges,
  // so the AI gets real dependency info instead of guessing.
  useEffect(() => {
    if (!selectedFile) return
    const relatedFiles = getRelatedFiles(selectedFile, edges)
    openFile(selectedFile, codebasePath, relatedFiles, relatedFiles.length === 0)
  }, [selectedFile])

  function handleSend() {
    if (!input.trim() || loading) return
    const relatedFiles = getRelatedFiles(selectedFile, edges)
    sendMessage(input.trim(), codebasePath, selectedFile, relatedFiles, relatedFiles.length === 0)
    setInput('')
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  return (
    <div style={{
      width: selectedFile ? `${width}px` : '0px',
      minWidth: selectedFile ? `${width}px` : '0px',
      height: '100%',
      background: '#161b22',
      borderRight: '1px solid #2a2a2a',
      overflow: 'hidden',
      transition: isResizing ? 'none' : 'width 0.2s ease, min-width 0.2s ease',
      display: 'flex',
      flexDirection: 'column',
      boxSizing: 'border-box',
      flexShrink: 0,
      position: 'relative',
    }}>

      {/* Drag handle — right edge of panel */}
      {selectedFile && (
        <div
          onMouseDown={handleMouseDown}
          onDoubleClick={toggleMaximize}
          style={{
            position: 'absolute',
            right: 0,
            top: 0,
            width: '4px',
            height: '100%',
            cursor: 'col-resize',
            background: 'transparent',
            zIndex: 10,
            transition: 'background 0.15s ease',
          }}
          onMouseEnter={e => e.currentTarget.style.background = '#58a6ff44'}
          onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
        />
      )}

      {selectedFile && (
        <>
          {/* Header */}
          <div style={{
            padding: '12px 16px',
            borderBottom: '1px solid #2a2a2a',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexShrink: 0,
            background: '#161b22',
          }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: '11px', color: '#555', fontFamily: 'monospace', marginBottom: '2px' }}>
                AI CHAT
              </div>
              <div style={{
                fontSize: '13px',
                color: '#58a6ff',
                fontFamily: 'monospace',
                fontWeight: 500,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}>
                {selectedFile.split('/').pop()}
              </div>
            </div>
            <button
              onClick={onClose}
              style={{
                background: 'none',
                border: '1px solid #30363d',
                color: '#555',
                borderRadius: '4px',
                cursor: 'pointer',
                padding: '2px 8px',
                fontSize: '12px',
                flexShrink: 0,
              }}
            >
              ✕
            </button>
          </div>

          {/* Messages */}
          <div style={{
            flex: 1,
            overflowY: 'auto',
            padding: '12px 16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
          }}>
            {messages.map((msg, i) => (
              <div key={i} style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: msg.role === 'user' ? 'flex-end' : 'flex-start',
              }}>
                <div style={{
                  fontSize: '10px',
                  color: '#555',
                  marginBottom: '3px',
                  fontFamily: 'monospace',
                }}>
                  {msg.role === 'user' ? 'you' : 'ai'}
                </div>
                <div style={{
                  maxWidth: '90%',
                  padding: '8px 12px',
                  borderRadius: msg.role === 'user'
                    ? '12px 12px 2px 12px'
                    : '12px 12px 12px 2px',
                  background: msg.role === 'user' ? '#1f3a5f' : '#1e1e1e',
                  border: `1px solid ${msg.role === 'user' ? '#2d5a8e' : '#2a2a2a'}`,
                  color: '#e0e0e0',
                  fontSize: '13px',
                  lineHeight: '1.5',
                  fontFamily: 'system-ui, sans-serif',
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-word',
                }}>
                  {msg.content}
                </div>
              </div>
            ))}

            {loading && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                <div style={{ fontSize: '10px', color: '#555', fontFamily: 'monospace' }}>ai</div>
                <div style={{
                  padding: '8px 12px',
                  borderRadius: '12px 12px 12px 2px',
                  background: '#1e1e1e',
                  border: '1px solid #2a2a2a',
                  color: '#555',
                  fontSize: '13px',
                }}>
                  thinking...
                </div>
              </div>
            )}

            {error && (
              <div style={{ color: '#e05252', fontSize: '12px', textAlign: 'center' }}>
                {error}
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input */}
          <div style={{
            padding: '12px 16px',
            borderTop: '1px solid #2a2a2a',
            display: 'flex',
            gap: '8px',
            flexShrink: 0,
            background: '#161b22',
          }}>
            <textarea
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask about this file..."
              rows={1}
              style={{
                flex: 1,
                background: '#0d1117',
                border: '1px solid #30363d',
                borderRadius: '8px',
                color: '#e0e0e0',
                fontSize: '13px',
                padding: '8px 12px',
                resize: 'none',
                fontFamily: 'system-ui, sans-serif',
                outline: 'none',
                lineHeight: '1.4',
              }}
            />
            <button
              onClick={handleSend}
              disabled={loading || !input.trim()}
              style={{
                background: loading || !input.trim() ? '#1a1a1a' : '#1f3a5f',
                border: '1px solid #30363d',
                borderRadius: '8px',
                color: loading || !input.trim() ? '#444' : '#58a6ff',
                cursor: loading || !input.trim() ? 'not-allowed' : 'pointer',
                padding: '8px 12px',
                fontSize: '13px',
                flexShrink: 0,
                transition: 'all 0.15s ease',
              }}
            >
              ↑
            </button>
          </div>
        </>
      )}
    </div>
  )
}
