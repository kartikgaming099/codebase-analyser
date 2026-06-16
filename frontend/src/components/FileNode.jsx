  import { Handle, Position } from 'reactflow'
  export default function FileNode({ data }) {
  console.log('NODE DATA:', data)

const EXTENSION_COLORS = {
  py: '#3572A5',
  js: '#f1e05a',
  jsx: '#61dafb',
  ts: '#3178c6',
  json: '#cbcb41',
  css: '#563d7c',
  md: '#999999',
  default: '#888888',
}

const EXTENSION_ICONS = {
  py: '🐍',
  js: '📜',
  jsx: '⚛️',
  ts: '📘',
  json: '🗂️',
  css: '🎨',
  md: '📄',
  default: '📄',
}

  const ext = data.label.split('.').pop()
  const color = EXTENSION_COLORS[ext] || EXTENSION_COLORS.default
  const icon = EXTENSION_ICONS[ext] || EXTENSION_ICONS.default

  return (
    <div style={{
      background: '#221c1cc7',
      borderRadius: '8px',
      border: '1px solid #14afcaf3',
      borderLeft: `4px solid ${color}`,
      minWidth: '160px',
      boxShadow: '0 2px 8px rgba(22, 184, 248, 0.35)',
      fontFamily: 'ui-monospace, "Cascadia Code", monospace',
      overflow: 'hidden',
      opacity: 1 ,
    }}>
      <Handle type="target" position={Position.Top} style={{ background: '#3f738d' }} />

      <div style={{ padding: '8px 12px', background: '#d1d1d6f6'}}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#161414', fontSize: '13px', fontWeight: 500 }}>
          <span>{icon}</span>
          <span>{data.label}</span>
        </div>
        <div style={{ marginTop: '4px', fontSize: '11px', color: '#1d2122' }}>
          {data.loc} lines
        </div>
      </div>

      <Handle type="source" position={Position.Bottom} style={{ background: '#3a74a3' }} />
    </div>
  )
}