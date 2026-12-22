import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, InputHTMLAttributes } from 'react'
import { loadProfile, saveProfileToServer, stageProfile, syncProfile } from '../lib/profile'
import type { ProfileData } from '../lib/profile'
import { getSession } from '../lib/api'
import { Button } from '../components/ui/button'
import IconButton from '../components/ui/IconButton'
import { Plus, X } from '../components/icons'

type FieldKey = keyof Omit<ProfileData, 'customFields'>
type SaveState = 'idle' | 'saving' | 'saved' | 'offline'

interface FieldSpec extends InputHTMLAttributes<HTMLInputElement> {
  key: FieldKey
  label: string
  half?: boolean
}

const SECTIONS: Array<{ title: string; fields: FieldSpec[] }> = [
  {
    title: 'Personal',
    fields: [
      { key: 'fullName', label: 'Full name', autoComplete: 'name', autoCapitalize: 'words' },
      { key: 'firstName', label: 'First name', half: true, autoComplete: 'given-name', autoCapitalize: 'words' },
      { key: 'lastName', label: 'Last name', half: true, autoComplete: 'family-name', autoCapitalize: 'words' },
      { key: 'email', label: 'Email', type: 'email', autoComplete: 'email' },
      { key: 'phone', label: 'Phone', type: 'tel', autoComplete: 'tel' },
      { key: 'dob', label: 'Date of birth', type: 'date', autoComplete: 'bday' },
      { key: 'gender', label: 'Gender', half: true },
      { key: 'maritalStatus', label: 'Marital status', half: true },
    ],
  },
  {
    title: 'Address',
    fields: [
      { key: 'address', label: 'Street address', autoComplete: 'street-address', autoCapitalize: 'words' },
      { key: 'city', label: 'City', half: true, autoComplete: 'address-level2', autoCapitalize: 'words' },
      { key: 'state', label: 'State or region', half: true, autoComplete: 'address-level1', autoCapitalize: 'words' },
      { key: 'zip', label: 'Postal code', half: true, autoComplete: 'postal-code', autoCapitalize: 'characters' },
      { key: 'country', label: 'Country', half: true, autoComplete: 'country-name', autoCapitalize: 'words' },
    ],
  },
  {
    title: 'Work',
    fields: [
      { key: 'employer', label: 'Employer', autoComplete: 'organization', autoCapitalize: 'words' },
      { key: 'occupation', label: 'Occupation', autoComplete: 'organization-title', autoCapitalize: 'words' },
    ],
  },
  {
    title: 'Identity',
    fields: [
      { key: 'nationality', label: 'Nationality', autoCapitalize: 'words' },
      { key: 'idNumber', label: 'ID number', autoComplete: 'off', autoCapitalize: 'characters' },
    ],
  },
]

function cleanCustomFields(profile: ProfileData): ProfileData {
  return {
    ...profile,
    customFields: profile.customFields
      .map((f) => ({ label: f.label.trim(), value: f.value.trim() }))
      .filter((f) => f.label && f.value),
  }
}

const SAVE_TEXT: Record<SaveState, string> = {
  idle: 'Changes save as you type.',
  saving: 'Saving…',
  saved: 'Saved',
  offline: "Saved on this phone. It will upload when you're back online.",
}

export default function ProfilePage({ onLogout }: { onLogout: () => void }) {
  const [profile, setProfile] = useState<ProfileData>(loadProfile)
  const [saveState, setSaveState] = useState<SaveState>('idle')
  const profileRef = useRef(profile)
  const timerRef = useRef<number | undefined>(undefined)
  const editedRef = useRef(false)

  useEffect(() => {
    const session = getSession()
    if (!session) return
    let cancelled = false
    const pull = () =>
      syncProfile(session.token)
        .then((synced) => {
          // Never replace the form under someone who has started typing.
          if (cancelled || editedRef.current) return
          profileRef.current = synced
          setProfile(synced)
          setSaveState('idle')
        })
        .catch(() => {
          if (!cancelled && !editedRef.current) setSaveState('offline')
        })
    void pull()
    const onOnline = () => {
      if (editedRef.current) void persist()
      else void pull()
    }
    window.addEventListener('online', onOnline)
    return () => {
      cancelled = true
      window.removeEventListener('online', onOnline)
    }
  }, [])

  const persist = async () => {
    window.clearTimeout(timerRef.current)
    timerRef.current = undefined
    // Half-finished custom rows stay on screen but aren't sent.
    const cleaned = cleanCustomFields(profileRef.current)
    const session = getSession()
    if (!session) return
    setSaveState('saving')
    try {
      await saveProfileToServer(session.token, cleaned)
      setSaveState('saved')
    } catch {
      setSaveState('offline')
    }
  }

  // Leaving the tab mid-debounce still uploads the last edit.
  useEffect(() => {
    return () => {
      if (timerRef.current !== undefined) void persist()
    }
  }, [])

  const edit = (next: ProfileData) => {
    editedRef.current = true
    profileRef.current = next
    setProfile(next)
    // On the phone at once; to the server when typing pauses.
    stageProfile(cleanCustomFields(next))
    window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => void persist(), 900)
  }

  const editCustom = (index: number, patch: Partial<{ label: string; value: string }>) =>
    edit({
      ...profile,
      customFields: profile.customFields.map((f, i) => (i === index ? { ...f, ...patch } : f)),
    })

  return (
    <div className="pb-8">
      <p className="text-[15px] leading-relaxed text-text-muted">
        Snappy fills forms from what you enter here.{' '}
        <span role="status" className={saveState === 'offline' ? 'text-warning' : ''}>
          {SAVE_TEXT[saveState]}
        </span>
      </p>

      {SECTIONS.map((section) => (
        <section key={section.title} className="mt-8">
          <h2 className="mb-4 text-lg font-semibold">{section.title}</h2>
          <div className="grid grid-cols-2 gap-x-3 gap-y-4">
            {section.fields.map(({ key, label, half, ...input }) => (
              <label key={key} className={half ? '' : 'col-span-2'}>
                <span className="mb-1.5 block text-sm font-medium">{label}</span>
                <input
                  className="field"
                  value={profile[key]}
                  onChange={(e: ChangeEvent<HTMLInputElement>) => edit({ ...profile, [key]: e.target.value })}
                  spellCheck={false}
                  {...input}
                />
              </label>
            ))}
          </div>
        </section>
      ))}

      <section className="mt-8">
        <h2 className="text-lg font-semibold">Anything else</h2>
        <p className="mt-1 text-sm leading-relaxed text-text-muted">
          Add details your forms often ask for, such as a passport number or next of kin.
        </p>
        <ul className="mt-4 flex flex-col gap-3">
          {profile.customFields.map((field, index) => (
            <li key={index} className="flex items-center gap-2">
              <input
                className="field"
                aria-label="Field name"
                placeholder="Name"
                value={field.label}
                maxLength={100}
                onChange={(e) => editCustom(index, { label: e.target.value })}
              />
              <input
                className="field"
                aria-label={`Value for ${field.label || 'new field'}`}
                placeholder="Value"
                value={field.value}
                maxLength={300}
                onChange={(e) => editCustom(index, { value: e.target.value })}
              />
              <IconButton
                label={`Remove ${field.label || 'field'}`}
                className="-mr-3"
                onClick={() =>
                  edit({ ...profile, customFields: profile.customFields.filter((_, i) => i !== index) })
                }
              >
                <X size={20} />
              </IconButton>
            </li>
          ))}
        </ul>
        <Button
          variant="tonal"
          className="mt-4"
          onClick={() => setProfile((p) => {
            const next = { ...p, customFields: [...p.customFields, { label: '', value: '' }] }
            profileRef.current = next
            editedRef.current = true
            return next
          })}
        >
          <Plus size={18} />
          Add a detail
        </Button>
      </section>

      <div className="mt-10 border-t border-border pt-4">
        <p className="text-sm text-text-muted">Signed in as {getSession()?.user.email}</p>
        <Button variant="danger" className="-ml-6 mt-1" onClick={onLogout}>Log out</Button>
      </div>
    </div>
  )
}
