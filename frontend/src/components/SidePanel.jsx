export default function SidePanel({ selectedFile, summary, loading, error, onClose }) {
  return (
    <div style={{
      width: selectedFile ? '320px' : '0px',
      minWidth: selectedFile ? '320px' : '0px',
      height: '100%',
      background: '#1e1e1e',
      color: '#fff',
      overflow: 'hidden',
      transition: 'width 0.2s ease',
      boxSizing: 'border-box',
      flexShrink: 0,
    }}>
      <div style={{ padding: '20px', width: '320px' }}>
        <button onClick={onClose} style={{ float: 'right', cursor: 'pointer' }}>✕</button>
        <h3 style={{ wordBreak: 'break-all' }}>{selectedFile}</h3>

        {loading && <p>Loading summary...</p>}
        {error && <p style={{ color: 'salmon' }}>{error}</p>}
        {summary && <p>{summary}</p>}
      </div>
    </div>
  )
}