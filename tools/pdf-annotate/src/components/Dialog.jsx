import { useEffect, useRef } from 'react'

export function Dialog({ title, accept, cancel, defaultName, onAccept, onClose }) {
  const inputRef = useRef(null)

  useEffect(() => {
    inputRef.current?.focus()
    inputRef.current?.select()
    const onKey = e => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="pdf-modal-backdrop" role="dialog" aria-modal="true" aria-label={title}>
      <form
        className="pdf-modal small-modal"
        onSubmit={e => {
          e.preventDefault()
          onAccept(inputRef.current?.value.trim())
        }}
      >
        <h2>{title}</h2>
        {defaultName !== undefined && (
          <input
            ref={inputRef}
            className="pdf-input"
            name="copyName"
            aria-label={title}
            required
            maxLength={120}
            defaultValue={defaultName}
          />
        )}
        <div className="pdf-modal-foot">
          <button type="button" className="ghost-btn" onClick={onClose}>
            {cancel}
          </button>
          <button type="submit" className="primary-btn">
            {accept}
          </button>
        </div>
      </form>
    </div>
  )
}
