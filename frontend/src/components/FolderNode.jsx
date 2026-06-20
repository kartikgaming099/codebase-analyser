import { useState } from 'react'

export default function FolderNode({ data }) {
  const [hovered, setHovered] = useState(false)

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        width: '100%',
        height: '100%',
        borderRadius: '12px',
        border: hovered ? '1px solid #58a6ff62' : '1px solid #30363d',
        background: hovered ? 'rgba(145, 148, 153, 0.2)' : 'rgba(22, 27, 34, 0.85)',
        transition: 'border 0.2s ease, background 0.2s ease',
        boxShadow: hovered ? '0 0 0 2px rgba(88,166,255,0.15), 0 4px 20px rgba(0,0,0,0.4)' : 'none',
      }}
    >
      <div style={{
        padding: '8px 14px',
        borderBottom: hovered ? '1px solid #58a6ff' : '1px solid #30363d',
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        background: hovered ? 'rgba(31, 41, 55, 0.98)' : 'rgba(33, 38, 45, 0.95)',
        borderRadius: '12px 12px 0 0',
        transition: 'all 0.2s ease',
      }}>
        <i
          className="ti ti-folder-filled"
          style={{ color: hovered ? '#58a6ff' : '#e3b341', fontSize: '15px', transition: 'color 0.2s ease' }}
          aria-hidden="true"
        />
        <span style={{
          color: hovered ? '#e6edf3' : '#8b949e',
          fontSize: '14px',
          fontWeight: 600,
          fontFamily: 'ui-monospace, monospace',
          transition: 'color 0.2s ease',
          textShadow: '0 1px 2px rgba(0,0,0,0.5)',
        }}>
          {data.label}
        </span>
      </div>
    </div>
  )
}