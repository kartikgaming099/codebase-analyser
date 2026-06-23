import { Handle, Position } from 'reactflow'

const EXTENSION_CONFIG = {
  py:  { color: '#3572A5', accent: '#5294cf', icon: 'ti-brand-python' },
  js:  { color: '#f1e05a', accent: '#f5ec8a', icon: 'ti-brand-javascript' },
  jsx: { color: '#61dafb', accent: '#9aeafc', icon: 'ti-components' },
  ts:  { color: '#3178c6', accent: '#5a9fd4', icon: 'ti-brand-typescript' },
  json:{ color: '#cbcb41', accent: '#e0e04a', icon: 'ti-braces' },
  css: { color: '#563d7c', accent: '#7b5ab0', icon: 'ti-palette' },
  md:  { color: '#aaaaaa', accent: '#cccccc', icon: 'ti-markdown' },
  default: { color: '#569cd6', accent: '#7ab4e0', icon: 'ti-file-code' },
}

function getLocColor(loc) {
  if (loc > 300) return '#e05252'
  if (loc > 150) return '#e09a52'
  if (loc > 75)  return '#e0d252'
  return '#52e07a'
}

export default function FileNode({ data, selected }) {
  const ext = data.label.split('.').pop()
  const config = EXTENSION_CONFIG[ext] || EXTENSION_CONFIG.default
  const locColor = getLocColor(data.loc || 0)
  const scale = data.isRootFile ? 1.5 : 1

  return (
    <div style={{
      position: 'relative',
      background: '#1a1a1a',
      borderRadius: '10px',
      border: `1px solid ${selected ? config.accent : '#333'}`,
      borderTop: `3px solid ${config.color}`,
      minWidth: `${170 * scale}px`,
      fontFamily: 'ui-monospace, "Cascadia Code", monospace',
      boxShadow: selected
        ? `0 0 0 2px ${config.color}40, 0 4px 20px rgba(0,0,0,0.5)`
        : '0 2px 10px rgba(0,0,0,0.4)',
      // opacity:data.dimmed?0.25:1,
      transition: 'all 0.15s ease,box-shadow 0.15s ease',
    }}>
      <Handle type="target" position={Position.Top} style={{ opacity: 0, pointerEvents: 'none' }} />

      <div style={{ padding: `${10 * scale}px ${14 * scale}px` }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
          <i className={`ti ${config.icon}`} style={{ fontSize: `${16 * scale}px`, color: config.color }} aria-hidden="true" />
          <span style={{ color: '#e8e8e8', fontSize: `16px`, fontWeight: 400, lineHeight:'1.6' }}>
            {data.label}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: `14px`, color: '#f8f7f7',fontWeight:'300',fontVariant:'tabular-nums' }}>
            {data.loc} lines
          </span>
          <span style={{
            fontSize: `${12 * scale}px`,
            padding: `${2 * scale}px ${6 * scale}px`,
            borderRadius: '4px',
            background: `${locColor}22`,
            color: locColor,
            border: `1px solid ${locColor}44`,
            textShadow: '0 1px 2px rgba(0,0,0,0.5)',
          }}>
            {data.loc > 300 ? 'large' : data.loc > 150 ? 'medium' : data.loc > 75 ? 'small' : 'tiny'}
          </span>
        </div>
      </div>

      <Handle type="source" position={Position.Bottom} style={{ opacity: 0, pointerEvents: 'none' }} />
    </div>
  )
}