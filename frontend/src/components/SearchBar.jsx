import { useState } from 'react'

export default function SearchBar({ onSearch }) {
  const [url, setUrl] = useState('')

  function handleSubmit(e) {
    e.preventDefault()
    if (url.trim()) onSearch(url.trim())
  }

  return (
    <form onSubmit={handleSubmit} style={{
      position: 'absolute', top: 16, left: 16, zIndex: 10,
      display: 'flex', gap: '8px'
    }}>
      <input
        type="text"
        value={url}
        onChange={e => setUrl(e.target.value)}
        placeholder="https://github.com/user/repo"
        style={{ width: '320px', padding: '8px', borderRadius: '6px', border: '1px solid #ccc' }}
      />
      <button type="submit" style={{ padding: '8px 16px', borderRadius: '6px' }}>
        Analyze
      </button>
    </form>
  )
}