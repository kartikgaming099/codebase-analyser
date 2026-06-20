export default function SidePanel({ selectedFile, summary, loading, error, onClose }) {
  return (
    <div style={{
      width: selectedFile ? '300px' : '0px',
      minWidth: selectedFile ? '300px' : '0px',
      height: '100%',
      background: '#141414',
      borderRight: '1px solid #2a2a2a',
      color: '#e0e0e0',
      overflow: 'hidden',
      transition: 'width 0.2s ease',
      boxSizing: 'border-box',
      flexShrink: 0,
    }}>
      <div style={{ padding: '20px', width: '300px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <span style={{ fontSize: '25px', color: '#ecece4', fontFamily: 'title' }}>AI SUMMARY</span>
          <button onClick={onClose} style={{ background: 'none', border: '1px solid #333', color: '#888', borderRadius: '4px', cursor: 'pointer', padding: '2px 8px' }}>✕</button>
        </div>
        <h3 style={{ fontSize: '14px', fontFamily: 'monospace', color: '#569cd6', marginBottom: '12px', wordBreak: 'break-all' }}>
          {selectedFile}
        </h3>
        {loading && (
          <p style={{ color: '#666', fontSize: '13px' }}>Analyzing...</p>
        )}
        {error && <p style={{ color: '#e05252', fontSize: '13px',fontFamily:"monospace" }}>{error}</p>}
        {summary && <p style={{ color: '#ccc', fontSize: '13px', lineHeight: '1.6', fontFamily:"monospace" }}>{summary}</p>}
      </div>
    </div>
  )
}