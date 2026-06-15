export default function SidePanel({ selectedFile, summary, loading, error, onClose }) {
  if (!selectedFile) return null

  return (
    <div style={{
      position: 'absolute',
      top: 0,
      right: 0,
      width: '320px',
      height: '100%',
      background: '#1e1e1e',
      color: '#fff',
      padding: '20px',
      boxShadow: '-2px 0 8px rgba(0,0,0,0.3)',
      overflowY: 'auto',
      zIndex: 10
    }}>
      <button onClick={onClose} style={{ float: 'right', cursor: 'pointer' }}>✕</button>
      <h3>{selectedFile}</h3>

      {loading && <p>Loading summary...</p>}
      {error && <p style={{ color: 'salmon' }}>{error}</p>}
      {summary && <p>{summary}</p>}
    </div>
  )
}