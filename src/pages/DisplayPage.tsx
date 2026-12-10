import { useEffect, useState } from 'react'
import { clearBackground, getBackground, setBackground } from '../background'
import { SettingsNav } from '../components/SettingsNav'

/** Settings → Display: how the app looks in this browser. */
export function DisplayPage() {
  const [hasImage, setHasImage] = useState<boolean | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)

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
      </div>
    </>
  )
}
