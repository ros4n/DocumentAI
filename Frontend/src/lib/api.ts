const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/+$/, '') ?? '/api'
const TOKEN_KEY = 'snappy:token'
const USER_KEY = 'snappy:user'

export interface AuthUser {
  id: number
  email: string
  name: string
}

/** `status` is 0 when the server could not be reached at all. */
export class ApiError extends Error {
  readonly status: number
  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

export function isAuthError(err: unknown): boolean {
  return err instanceof ApiError && (err.status === 401 || err.status === 403)
}

async function request<T>(
  path: string,
  options: { method?: string; body?: unknown; token?: string; keepalive?: boolean } = {}
): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (options.token) headers['Authorization'] = `Token ${options.token}`
  let res: Response
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      keepalive: options.keepalive,
    })
  } catch {
    throw new ApiError("Can't reach Snappy. Check your connection and try again.", 0)
  }
  let data: unknown = null
  try {
    data = await res.json()
  } catch {
    /* no body */
  }
  if (!res.ok) {
    const err = data && typeof data === 'object' && 'error' in data
      ? String((data as { error: unknown }).error)
      : `Server error (HTTP ${res.status})`
    throw new ApiError(err, res.status)
  }
  return data as T
}

export function saveSession(token: string, user: AuthUser): void {
  localStorage.setItem(TOKEN_KEY, token)
  localStorage.setItem(USER_KEY, JSON.stringify(user))
}

export function getSession(): { token: string; user: AuthUser } | null {
  try {
    const token = localStorage.getItem(TOKEN_KEY)
    const rawUser = localStorage.getItem(USER_KEY)
    if (!token || !rawUser) return null
    return { token, user: JSON.parse(rawUser) as AuthUser }
  } catch {
    return null
  }
}

export function clearSession(): void {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(USER_KEY)
}

export interface AuthResponse {
  token: string
  user: AuthUser
}

export function apiRegister(name: string, email: string, password: string): Promise<AuthResponse> {
  return request<AuthResponse>('/auth/register/', {
    method: 'POST',
    body: { name, email, password },
  })
}

export function apiLogin(email: string, password: string): Promise<AuthResponse> {
  return request<AuthResponse>('/auth/login/', {
    method: 'POST',
    body: { email, password },
  })
}

export function apiMe(token: string): Promise<AuthUser> {
  return request<AuthUser>('/auth/me/', { token })
}

export interface CustomField {
  label: string
  value: string
}

/** Wire format of /profile/ — snake_case, matching ProfileSerializer. */
export interface ProfilePayload {
  full_name: string
  first_name: string
  last_name: string
  email: string
  phone: string
  dob: string
  address: string
  city: string
  state: string
  zip: string
  country: string
  employer: string
  occupation: string
  gender: string
  marital_status: string
  nationality: string
  id_number: string
  custom_fields: CustomField[]
}

export function apiGetProfile(token: string): Promise<ProfilePayload> {
  return request<ProfilePayload>('/profile/', { token })
}

export function apiSaveProfile(token: string, profile: ProfilePayload): Promise<ProfilePayload> {
  return request<ProfilePayload>('/profile/', { method: 'PUT', token, body: profile })
}

export interface ScanRecord {
  id: number
  created_at: string
  name: string
  scan_type: 'image' | 'pdf'
  source: 'camera' | 'upload' | 'pdf'
  preview_image: string
  ocr_text: string
  ocr_engine: string
  pages: number
  filled_image: string
  filled_at: string | null
}

export interface ScanCreateInput {
  scan_type: 'image' | 'pdf'
  source: 'camera' | 'upload' | 'pdf'
  name?: string
  preview_image?: string
  ocr_text?: string
  ocr_engine?: string
  pages?: number
  filled_image?: string
}

export function apiListScans(
  token: string,
  params: { search?: string; type?: string; status?: string } = {}
): Promise<ScanRecord[]> {
  const qs = new URLSearchParams()
  if (params.search) qs.set('search', params.search)
  if (params.type) qs.set('type', params.type)
  if (params.status) qs.set('status', params.status)
  const query = qs.toString()
  return request<ScanRecord[]>(`/scans/${query ? `?${query}` : ''}`, { token })
}

export function apiCreateScan(token: string, input: ScanCreateInput): Promise<ScanRecord> {
  return request<ScanRecord>('/scans/', { method: 'POST', token, body: input })
}

export function apiDeleteScan(token: string, id: number): Promise<void> {
  return request<void>(`/scans/${id}/`, { method: 'DELETE', token, keepalive: true })
}

export function apiUpdateScan(
  token: string,
  id: number,
  patch: Partial<Pick<ScanRecord, 'name' | 'filled_image' | 'ocr_text' | 'ocr_engine' | 'pages'>>
): Promise<ScanRecord> {
  return request<ScanRecord>(`/scans/${id}/`, { method: 'PATCH', token, body: patch })
}

export interface OcrApiResult {
  text: string
  pages: number
  engine: string
}

export async function apiOcr(token: string, file: File): Promise<OcrApiResult> {
  const form = new FormData()
  form.append('file', file)
  const res = await fetch(`${API_BASE}/ocr/`, {
    method: 'POST',
    headers: { Authorization: `Token ${token}` },
    body: form,
  })
  let data: unknown = null
  try {
    data = await res.json()
  } catch {
    /* no body */
  }
  if (!res.ok) {
    const err = data && typeof data === 'object' && 'error' in data
      ? String((data as { error: unknown }).error)
      : `Server error (HTTP ${res.status})`
    throw new Error(err)
  }
  return data as OcrApiResult
}

/* ── Field detection (Tier 1 — backend VLM) ─────────────────────────── */

export async function apiDetectFields(
  token: string | null,
  file: Blob,
  filename = 'page.jpg',
  timeoutMs = 15000
): Promise<unknown> {
  const form = new FormData()
  form.append('image', file, filename)
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(`${API_BASE}/documents/detect-fields/`, {
      method: 'POST',
      headers: token ? { Authorization: `Token ${token}` } : undefined,
      body: form,
      signal: controller.signal,
    })
    let data: unknown = null
    try {
      data = await res.json()
    } catch {
      /* no body */
    }
    if (!res.ok) {
      const err =
        data && typeof data === 'object' && 'error' in data
          ? String((data as { error: unknown }).error)
          : `Field detection server error (HTTP ${res.status})`
      throw new Error(err)
    }
    return data
  } finally {
    window.clearTimeout(timer)
  }
}
