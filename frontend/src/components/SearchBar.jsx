import { useState } from 'react'

export default function SearchBar({ onSearch }) {
  const [url, setUrl] = useState('')

  function handleSubmit(e) {
    e.preventDefault()
    if (url.trim()) onSearch(url.trim())
  }

  return (
    <form onSubmit={handleSubmit} style={{
      // position: 'absolute', top: 16, left: 16, zIndex: 10,
      // display: 'flex', gap: '8px'
    }}>
      <input
        type="text"
        value={url}
        onChange={e => setUrl(e.target.value)}
        placeholder="https://github.com/user/repo"
        style={{
          width: '280px',
          padding: '6px 6px',
          borderRadius: '6px',
          border: '1px solid #30363d',
          background: '#0d1117',
          color: '#e6edf3',
          fontSize: '13px',
          fontFamily: 'monospace',
          outline: 'none',
        }}
      />
      <button type="submit" style={{
        padding: '6px 14px',
        borderRadius: '6px',
        border: '1px solid #30363d',
        background: '#21262d',
        color: '#e6edf3',
        fontSize: '13px',
        cursor: 'pointer',
      }}>
        Analyze
      </button>
    </form>
  )
}