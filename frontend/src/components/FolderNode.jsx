export default function FolderNode({ data }) {

  return (
    <div style={{
        width: '100%',
        height: '100%',
        borderRadius: '12px',
        border:  '1px solid #30363d',
        background:  'rgba(22, 27, 34, 0.5)',
        boxSizing:'border-box',
      }}
    >
      <div style={{
        padding: '8px 14px',
        borderBottom:  '1px solid #30363d',
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        background: 'rgba(33, 38, 45, 0.95)',
        borderRadius: '12px 12px 0 0',
      }}>
        <i
          className="ti ti-folder-filled"
          style={{ color:  '#e3b341', fontSize: '15px', transition: 'color 0.2s ease' }}
          aria-hidden="true"
        />
        <span style={{
          color: '#8b949e',
          fontSize: '14px',
          fontWeight: 600,
          fontFamily: 'ui-monospace, monospace',
        }}>
          {data.label}
        </span>
      </div>
    </div>
  )
}