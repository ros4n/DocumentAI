const CACHE = 'snappy-share'
const KEY = '/shared-file'

/** File handed over by Android's share sheet (stored by sw.js). Read once. */
export async function takeSharedFile(): Promise<File | null> {
  try {
    if (!('caches' in window) || !(await caches.has(CACHE))) return null
    const cache = await caches.open(CACHE)
    const res = await cache.match(KEY)
    if (!res) return null
    await cache.delete(KEY)
    const blob = await res.blob()
    const name = decodeURIComponent(res.headers.get('X-File-Name') ?? 'shared')
    return new File([blob], name, { type: res.headers.get('Content-Type') ?? blob.type })
  } catch {
    return null
  }
}
