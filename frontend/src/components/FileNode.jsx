import { useState } from 'react'
import { Handle, Position} from 'reactflow'

const EXTENSION_CONFIG = {
  py: { color: '#3572A5', accent: '#5294cf', icon: 'ti-brand-python' },
  js: { color: '#f1e05a', accent: '#f5ec8a', icon: 'ti-brand-javascript' },
  jsx: { color: '#61dafb', accent: '#9aeafc', icon: 'ti-components' },
  ts: { color: '#3178c6', accent: '#5a9fd4', icon: 'ti-brand-typescript' },
  json: { color: '#cbcb41', accent: '#e0e04a', icon: 'ti-braces' },
  css: { color: '#563d7c', accent: '#7b5ab0', icon: 'ti-palette' },
  md: { color: '#aaaaaa', accent: '#cccccc', icon: 'ti-markdown' },
  default: { color: '#569cd6', accent: '#7ab4e0', icon: 'ti-file-code' },
}

function getLocColor(loc) {
  if (loc > 300) return '#e05252'
  if (loc > 150) return '#e09a52'
  if (loc > 75) return '#e0d252'
  return '#52e07a'
}

export default function FileNode({ data, selected }) {
  const [showTooltip, setShowTooltip] = useState(false)
  const ext = data.label.split('.').pop()
  const config = EXTENSION_CONFIG[ext] || EXTENSION_CONFIG.default
  const locColor = getLocColor(data.loc || 0)
  const scale = data.isRootFile ? 1.5 : 1

  return (
    <div
      onMouseEnter={() => setShowTooltip(true)}
      onMouseLeave={() => setShowTooltip(false)}
      style={{
        position: 'relative',
        background: '#1a1a1a',
        borderRadius: '10px',
        border: `1px solid ${selected ? config.accent : '#333'}`,
        borderTop: `3px solid ${config.color}`,
        width: `${170 * scale}px`,
        maxWidth: `${220 * scale}px`,
        fontFamily: 'ui-monospace, "Cascadia Code", monospace',
        boxShadow: selected
          ? `0 0 0 2px ${config.color}40, 0 4px 20px rgba(0,0,0,0.5)`
          : '0 2px 10px rgba(0,0,0,0.4)',
        transition: 'opacity 0.15s ease, box-shadow 0.15s ease',
      }}
    >
      <Handle type="target" position={Position.Top} style={{ opacity: 0, pointerEvents: 'none' }} />

      {/* Tooltip */}
      {showTooltip && (
        <div style={{
          position: 'absolute',
          bottom: '110%',
          left: '50%',
          transform: 'translateX(-50%)',
          background: '#1f2937',
          border: '1px solid #374151',
          borderRadius: '6px',
          padding: '6px 10px',
          fontSize: '12px',
          color: '#e0e0e0',
          fontFamily: 'ui-monospace, monospace',
          whiteSpace: 'nowrap',
          zIndex: 99999,
          pointerEvents: 'none',
          boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
        }}>
          {data.path || data.label}
          <div style={{
            position: 'absolute',
            top: '100%',
            left: '50%',
            transform: 'translateX(-50%)',
            width: 0,
            height: 0,
            borderLeft: '5px solid transparent',
            borderRight: '5px solid transparent',
            borderTop: '5px solid #374151',
          }} />
        </div>
      )}

      <div style={{ padding: `${10 * scale}px ${14 * scale}px` }}>
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          marginBottom: '6px',
        }}>
          <i
            className={`ti ${config.icon}`}
            style={{ fontSize: `${16 * scale}px`, color: config.color, flexShrink: 0 }}
            aria-hidden="true"
          />
          <span style={{
            color: '#e8e8e8',
            fontSize: `${14 * scale}px`,
            fontWeight: 400,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            display: 'block',
            maxWidth: '100%',
          }}>
            {data.label}
          </span>
        </div>

        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}>
          <span style={{
            fontSize: `${11 * scale}px`,
            color: '#666',
            fontWeight: 300,
            fontVariant: 'tabular-nums',
          }}>
            {data.loc} lines
          </span>
          <span style={{
            fontSize: `${10 * scale}px`,
            padding: `${2 * scale}px ${6 * scale}px`,
            borderRadius: '4px',
            background: `${locColor}22`,
            color: locColor,
            border: `1px solid ${locColor}44`,
          }}>
            {data.loc > 300 ? 'large' : data.loc > 150 ? 'medium' : data.loc > 75 ? 'small' : 'tiny'}
          </span>
        </div>
      </div>

      <Handle type="source" position={Position.Bottom} style={{ opacity: 0, pointerEvents: 'none' }} />
    </div>
  )
}