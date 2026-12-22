import { apiGetProfile, apiSaveProfile } from './api'
import type { CustomField, ProfilePayload } from './api'

export interface ProfileData {
  fullName: string
  firstName: string
  lastName: string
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
  maritalStatus: string
  nationality: string
  idNumber: string
  customFields: CustomField[]
}

const PROFILE_KEY = 'snappy:profile'
/** Id of the account the cached profile belongs to. */
const OWNER_KEY = 'snappy:profile-owner'
/** Set while local edits have not reached the server yet. */
const PENDING_KEY = 'snappy:profile-pending'
/** Set once this device has completed a full two-way sync (see syncProfile). */
const SYNCED_KEY = 'snappy:profile-synced'

export const EMPTY_PROFILE: ProfileData = {
  fullName: '',
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  dob: '',
  address: '',
  city: '',
  state: '',
  zip: '',
  country: '',
  employer: '',
  occupation: '',
  gender: '',
  maritalStatus: '',
  nationality: '',
  idNumber: '',
  customFields: [],
}

export function loadProfile(): ProfileData {
  try {
    const raw = localStorage.getItem(PROFILE_KEY)
    if (!raw) return { ...EMPTY_PROFILE }
    const parsed = JSON.parse(raw) as Partial<ProfileData>
    return { ...EMPTY_PROFILE, ...parsed }
  } catch {
    return { ...EMPTY_PROFILE }
  }
}

export function saveProfile(profile: ProfileData): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile))
  } catch {
    /* storage unavailable */
  }
}

export function prefillProfileName(name: string, overwrite = false): void {
  const trimmed = name.trim()
  if (!trimmed) return
  const profile = loadProfile()
  if (!overwrite && profile.fullName.trim()) return
  const parts = trimmed.split(/\s+/)
  saveProfile({
    ...profile,
    fullName: trimmed,
    firstName: parts[0] ?? '',
    lastName: parts.slice(1).join(' '),
  })
}

export function hasProfileData(profile: ProfileData): boolean {
  if (profile.customFields.some((f) => f.label.trim() && f.value.trim())) return true
  return FIXED_KEYS.some((key) => profile[key].trim().length > 0)
}

const FIXED_KEYS = Object.keys(EMPTY_PROFILE).filter(
  (k) => k !== 'customFields'
) as (keyof Omit<ProfileData, 'customFields'>)[]

const WIRE_KEYS = {
  fullName: 'full_name',
  firstName: 'first_name',
  lastName: 'last_name',
  email: 'email',
  phone: 'phone',
  dob: 'dob',
  address: 'address',
  city: 'city',
  state: 'state',
  zip: 'zip',
  country: 'country',
  employer: 'employer',
  occupation: 'occupation',
  gender: 'gender',
  maritalStatus: 'marital_status',
  nationality: 'nationality',
  idNumber: 'id_number',
} as const satisfies Record<keyof Omit<ProfileData, 'customFields'>, keyof ProfilePayload>

export function profileToPayload(profile: ProfileData): ProfilePayload {
  const out: Partial<ProfilePayload> = { custom_fields: profile.customFields }
  for (const key of FIXED_KEYS) out[WIRE_KEYS[key]] = profile[key]
  return out as ProfilePayload
}

export function profileFromPayload(payload: ProfilePayload): ProfileData {
  const out: ProfileData = { ...EMPTY_PROFILE }
  for (const key of FIXED_KEYS) out[key] = payload[WIRE_KEYS[key]] ?? ''
  out.customFields = Array.isArray(payload.custom_fields)
    ? payload.custom_fields
        .filter((f) => f && typeof f.label === 'string' && typeof f.value === 'string')
        .map((f) => ({ label: f.label, value: f.value }))
    : []
  return out
}

function getFlag(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function setFlag(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    /* storage unavailable */
  }
}

/** Drop the cached details when a different account signs in on this device. */
export function claimProfile(userId: number): void {
  const owner = getFlag(OWNER_KEY)
  if (owner !== null && owner !== String(userId)) {
    setFlag(PROFILE_KEY, null)
    setFlag(PENDING_KEY, null)
    setFlag(SYNCED_KEY, null)
  }
  setFlag(OWNER_KEY, String(userId))
}

/**
 * Reconcile the cached profile with the server.
 * - Unsent local edits win and are pushed.
 * - The first sync on a device fills gaps in the server copy from the local
 *   one: older versions never sent names, ID numbers or custom fields.
 * - Otherwise the server copy replaces the cache.
 */
export async function syncProfile(token: string): Promise<ProfileData> {
  if (getFlag(PENDING_KEY)) {
    const local = loadProfile()
    await saveProfileToServer(token, local)
    return local
  }
  const server = profileFromPayload(await apiGetProfile(token))
  // Edits made while the request was in flight are newer than the response.
  if (getFlag(PENDING_KEY)) return loadProfile()

  if (!getFlag(SYNCED_KEY)) {
    const local = loadProfile()
    let recovered = false
    for (const key of FIXED_KEYS) {
      if (!server[key].trim() && local[key].trim()) {
        server[key] = local[key]
        recovered = true
      }
    }
    if (server.customFields.length === 0 && local.customFields.length > 0) {
      server.customFields = local.customFields
      recovered = true
    }
    saveProfile(server)
    if (recovered) await saveProfileToServer(token, server)
    setFlag(SYNCED_KEY, '1')
    return server
  }
  saveProfile(server)
  return server
}

/** Saves locally first, so a failed request never loses an edit. */
export async function saveProfileToServer(token: string, profile: ProfileData): Promise<void> {
  saveProfile(profile)
  setFlag(PENDING_KEY, '1')
  await apiSaveProfile(token, profileToPayload(profile))
  // Only clear if nothing newer was written while this request was running.
  if (getFlag(PROFILE_KEY) === JSON.stringify(profile)) {
    setFlag(PENDING_KEY, null)
    setFlag(SYNCED_KEY, '1')
  }
}

/** Record an edit locally before the debounced upload runs. */
export function stageProfile(profile: ProfileData): void {
  saveProfile(profile)
  setFlag(PENDING_KEY, '1')
}
