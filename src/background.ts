import { del, get, set } from 'idb-keyval'

/**
 * An optional picture behind the app. Kept in this browser's IndexedDB,
 * never in the budget file, so each device picks its own.
 */

const KEY = 'naught.background'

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

/** Put the saved picture, if any, behind the page. */
export async function applyBackground(): Promise<void> {
  show(await getBackground())
}

/** Take the picture off the page without forgetting it. */
export function hideBackground(): void {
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
