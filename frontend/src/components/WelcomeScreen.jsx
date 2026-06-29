export default function WelcomeScreen() {
  return (
    <div style={{
      position: 'absolute',
      top: 0, left: 0, right: 0, bottom: 0,
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '12px',
      fontFamily: 'ui-monospace, monospace',
    }}>
      <i className="ti ti-git-branch" style={{ fontSize: '40px', color: '#30363d' }} aria-hidden="true" />
      <p style={{ color: '#8b949e', fontSize: '14px' }}>
        Paste a GitHub repository URL or upload local repository above to visualize its structure
      </p>
    </div>
  )
}