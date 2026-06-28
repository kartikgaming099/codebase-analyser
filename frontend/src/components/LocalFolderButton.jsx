import { useRef, useState } from 'react'

const SKIP_DIR_NAMES = ['node_modules', '.git', '__pycache__', 'venv', '.venv', 'env', 'dist', 'build', '.next']

function shouldSkip(relativePath) {
  const parts = relativePath.split('/')
  return parts.some(p => SKIP_DIR_NAMES.includes(p))
}

export default function LocalFolderButton({ onGraphReady }) {
  const inputRef = useRef(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState(null)

  function handleClick() {
    inputRef.current?.click()
  }

  async function handleFolderSelect(e) {
    const files = Array.from(e.target.files)
    if (files.length === 0) return

    const filteredFiles = files.filter(file => !shouldSkip(file.webkitRelativePath || file.name))
    if (filteredFiles.length === 0) return

    setUploading(true)
    setError(null)

    try {
      // Step 1 — upload files to backend
      const formData = new FormData()
      filteredFiles.forEach(file => {
        formData.append('files', file, file.webkitRelativePath || file.name)
      })

      const uploadRes = await fetch('http://127.0.0.1:8000/api/upload-folder', {
        method: 'POST',
        body: formData,
      })

      if (!uploadRes.ok) {
        const err = await uploadRes.json()
        throw new Error(err.detail || 'Upload failed')
      }

      const { path, files_saved } = await uploadRes.json()
      console.log(`Uploaded ${files_saved} files, path: ${path}`)

      // Step 2 — call /api/graph with the returned path
      onGraphReady(path)

    } catch (err) {
      console.error('Local folder upload failed:', err)
      setError(err.message)
    } finally {
      setUploading(false)
      // reset input so same folder can be re-selected
      e.target.value = ''
    }
  }

  return (
    <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
      <input
        ref={inputRef}
        type="file"
        webkitdirectory="true"
        multiple
        style={{ display: 'none' }}
        onChange={handleFolderSelect}
      />

      <button
        onClick={handleClick}
        disabled={uploading}
        title="Analyze local folder"
        style={{
          width: '34px',
          height: '34px',
          borderRadius: '6px',
          border: '1px solid #30363d',
          background: '#21262d',
          color: uploading ? '#444' : '#8b949e',
          cursor: uploading ? 'not-allowed' : 'pointer',
          fontFamily: 'monospace',
          fontSize: '20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        {uploading ? '⏳' : '+'}
      </button>

      {error && (
        <div style={{
          position: 'absolute',
          top: '40px',
          left: 0,
          background: '#161b22',
          border: '1px solid #e05252',
          borderRadius: '6px',
          padding: '8px 12px',
          fontSize: '12px',
          color: '#e05252',
          whiteSpace: 'nowrap',
          zIndex: 100,
        }}>
          {error}
        </div>
      )}
    </div>
  )
}