import { del, get, set } from 'idb-keyval'

/**
 * An optional picture behind the app. Kept in this browser's IndexedDB,
 * never in the budget file, so each device picks its own.
 */

const KEY = 'naught.background'
const OPACITY_KEY = 'naught.surfaceOpacity'

/** Lower than this and text on the cards and sidebar gets hard to read. */
export const MIN_OPACITY = 20

let url: string | null = null

function show(image: Blob | undefined): void {
  if (url) URL.revokeObjectURL(url)
  url = image ? URL.createObjectURL(image) : null
  const { style } = document.body
  style.backgroundImage = url ? `url(${url})` : ''
  style.backgroundSize = url ? 'cover' : ''
  style.backgroundPosition = url ? 'center' : ''
}

export const getBackground = () => get<Blob>(KEY)

/** How solid the cards, tables and sidebar are, as a percentage. Below 100 the background shows through. */
export function getOpacity(): number {
  try {
    const n = Number(localStorage.getItem(OPACITY_KEY) ?? 100)
    return n >= MIN_OPACITY && n <= 100 ? n : 100
  } catch {
    return 100
  }
}

function showOpacity(percent: number): void {
  if (percent === 100) document.documentElement.style.removeProperty('--surface-opacity')
  else document.documentElement.style.setProperty('--surface-opacity', `${percent}%`)
}

export function setOpacity(percent: number): void {
  try {
    if (percent === 100) localStorage.removeItem(OPACITY_KEY)
    else localStorage.setItem(OPACITY_KEY, String(percent))
  } catch {
    // storage unavailable; still apply for this session
  }
  showOpacity(percent)
}

/** Put the saved picture, if any, behind the page and fade the surfaces over it. */
export async function applyBackground(): Promise<void> {
  showOpacity(getOpacity())
  show(await getBackground())
}

/** Take the picture and the fading off the page without forgetting them. */
export function hideBackground(): void {
  showOpacity(100)
  show(undefined)
}

export async function setBackground(image: Blob): Promise<void> {
  await set(KEY, image)
  show(image)
}

export async function clearBackground(): Promise<void> {
  await del(KEY)
  show(undefined)
}
