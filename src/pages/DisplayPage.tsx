import { useEffect, useState } from 'react'
import { MIN_OPACITY, clearBackground, getBackground, getOpacity, setBackground, setOpacity } from '../background'
import { SettingsNav } from '../components/SettingsNav'

/** Settings → Display: how the app looks in this browser. */
export function DisplayPage() {
  const [hasImage, setHasImage] = useState<boolean | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const [opacity, setOpacityState] = useState(getOpacity)

  useEffect(() => {
    getBackground().then((image) => setHasImage(!!image))
  }, [])

  const onFile = async (f: File | undefined) => {
    if (!f) return
    setError(null)
    try {
      await setBackground(f)
      setHasImage(true)
    } catch (e) {
      setError(`Could not save the image: ${(e as Error).message}`)
    }
  }

  const remove = async () => {
    await clearBackground()
    setHasImage(false)
  }

  return (
    <>
      <header className="page-header">
        <h2>Settings</h2>
        <SettingsNav />
        <span className="muted">How Naught looks in this browser.</span>
      </header>
      <div className="page-body">
        <section className="card">
          <h3>Background image</h3>
          <p className="muted">
            A picture stretched to fill the window behind the app. It stays in this browser, not in your budget file, so each
            device picks its own.
          </p>
          <p>
            <input type="file" accept="image/*" onChange={(e) => onFile(e.target.files?.[0])} />{' '}
            {hasImage && (
              <button className="secondary" onClick={remove}>
                Remove
              </button>
            )}
          </p>
          {error && <p className="small neg">{error}</p>}
        </section>
        <section className="card">
          <h3>Panel opacity</h3>
          <p className="muted">How solid the cards, tables and sidebar are. Lower it to let the background show through.</p>
          <p style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <input
              type="range"
              aria-label="Panel opacity"
              min={MIN_OPACITY}
              max={100}
              step={5}
              value={opacity}
              onChange={(e) => {
                const percent = Number(e.target.value)
                setOpacity(percent)
                setOpacityState(percent)
              }}
            />
            <span>{opacity}%</span>
          </p>
        </section>
      </div>
    </>
  )
}
