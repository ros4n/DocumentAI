import { useCallback, useEffect, useRef, useState } from 'react'
import { MotionConfig } from 'framer-motion'
import { toast } from 'sonner'

import ProfilePage from './ProfilePage'
import CaptureFlow from './home/CaptureFlow'
import TabBar from '../components/TabBar'
import type { Tab } from '../components/TabBar'
import ScansLibrary from '../components/ScansLibrary'
import type { LoadState } from '../components/ScansLibrary'
import ScanDetailDialog from '../components/dialogs/ScanDetailDialog'
import EngineSettingsDialog from '../components/dialogs/EngineSettingsDialog'
import FullscreenImageViewer from '../components/FullscreenImageViewer'
import IconButton from '../components/ui/IconButton'
import { Gear } from '../components/icons'
import { apiDeleteScan, apiListScans, apiUpdateScan, getSession } from '../lib/api'
import type { ScanRecord } from '../lib/api'
import { syncProfile } from '../lib/profile'
import { takeSharedFile } from '../lib/sharedFile'
import { useBackHandler } from '../hooks/useBackHandler'
import { useEngineSettings } from '../hooks/useEngineSettings'

const TITLES: Record<Tab, string> = { scan: 'Snappy', scans: 'My scans', details: 'My details' }
const UNDO_MS = 5000

export default function HomePage({ onLogout }: { onLogout: () => void }) {
  const [tab, setTab] = useState<Tab>('scan')
  const [scans, setScans] = useState<ScanRecord[]>([])
  const [listState, setListState] = useState<LoadState>('loading')
  const [openId, setOpenId] = useState<number | null>(null)
  const [inspecting, setInspecting] = useState(false)
  const [sharedFile, setSharedFile] = useState<File | null>(null)
  const mainRef = useRef<HTMLElement>(null)
  const settings = useEngineSettings()

  const loadScans = useCallback(async () => {
    const session = getSession()
    if (!session) return
    setListState('loading')
    try {
      const list = await apiListScans(session.token)
      // Keep anything created while the request was in flight, and keep rows
      // hidden that are waiting out their undo.
      setScans((prev) => [
        ...prev.filter((p) => !list.some((s) => s.id === p.id)),
        ...list.filter((s) => !pendingDeletes.current.has(s.id)),
      ])
      setListState('ready')
    } catch {
      setListState('error')
    }
  }, [])

  useEffect(() => {
    void loadScans()
    // Fetch saved details up front: filling needs them on a new phone too.
    const session = getSession()
    if (session) syncProfile(session.token).catch(() => { /* the cached copy is used */ })
    void takeSharedFile().then((file) => {
      if (file) {
        setTab('scan')
        setSharedFile(file)
      }
    })
  }, [loadScans])

  // Android convention: Back from any other tab returns to the first one.
  useBackHandler(tab !== 'scan', () => setTab('scan'))

  const changeTab = (next: Tab) => {
    if (next === tab) mainRef.current?.scrollTo({ top: 0, behavior: 'smooth' })
    setTab(next)
  }
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 })
  }, [tab])

  // Snackbars sit above the shutter / main actions, not on top of them.
  useEffect(() => {
    const root = document.documentElement
    root.style.setProperty('--toast-bottom', tab === 'scan' ? '204px' : '88px')
    return () => {
      root.style.removeProperty('--toast-bottom')
    }
  }, [tab])

  const upsertScan = (record: ScanRecord) =>
    setScans((prev) =>
      prev.some((s) => s.id === record.id)
        ? prev.map((s) => (s.id === record.id ? record : s))
        : [record, ...prev]
    )

  /* Deleting hides the row at once and tells the server when the undo window
     closes, or straight away if the app is being closed. */
  const pendingDeletes = useRef(new Map<number, { scan: ScanRecord; timer: number }>())

  const restore = (scan: ScanRecord) =>
    setScans((prev) => [...prev, scan].sort((a, b) => b.created_at.localeCompare(a.created_at)))

  const commitDelete = useCallback((id: number) => {
    const entry = pendingDeletes.current.get(id)
    const session = getSession()
    if (!entry || !session) return
    window.clearTimeout(entry.timer)
    pendingDeletes.current.delete(id)
    apiDeleteScan(session.token, id).catch(() => {
      restore(entry.scan)
      toast.error("Couldn't delete the scan. Check your connection.")
    })
  }, [])

  useEffect(() => {
    const flush = () => [...pendingDeletes.current.keys()].forEach(commitDelete)
    window.addEventListener('pagehide', flush)
    return () => {
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [commitDelete])

  const deleteScan = (scan: ScanRecord) => {
    setOpenId(null)
    setScans((prev) => prev.filter((s) => s.id !== scan.id))
    pendingDeletes.current.set(scan.id, {
      scan,
      timer: window.setTimeout(() => commitDelete(scan.id), UNDO_MS),
    })
    toast('Scan deleted', {
      duration: UNDO_MS - 200,
      action: {
        label: 'Undo',
        onClick: () => {
          const entry = pendingDeletes.current.get(scan.id)
          if (!entry) return
          window.clearTimeout(entry.timer)
          pendingDeletes.current.delete(scan.id)
          restore(scan)
        },
      },
    })
  }

  const renameScan = async (id: number, name: string) => {
    const session = getSession()
    if (!session) return
    try {
      upsertScan(await apiUpdateScan(session.token, id, { name }))
    } catch {
      toast.error("Couldn't rename the scan. Check your connection.")
    }
  }

  const openScan = scans.find((s) => s.id === openId) ?? null

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex h-full flex-col">
        <header className="flex h-16 shrink-0 items-center gap-3 pl-5 pr-2 pt-[env(safe-area-inset-top)]">
          {tab === 'scan' && <img src="/icon.svg" alt="" className="size-8" />}
          <p className="flex-1 truncate text-[22px] font-semibold" role={tab === 'scan' ? undefined : 'heading'} aria-level={tab === 'scan' ? undefined : 1}>
            {TITLES[tab]}
          </p>
          <IconButton label="Settings" onClick={settings.openSettings}>
            <Gear size={24} />
          </IconButton>
        </header>

        <main ref={mainRef} className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-5">
          {/* Stays mounted so a scan in progress survives a look at another tab. */}
          <div className={tab === 'scan' ? '-mx-2 flex min-h-[420px] flex-1 flex-col' : 'hidden'}>
            <CaptureFlow
              active={tab === 'scan'}
              sharedFile={sharedFile}
              onScanCreated={upsertScan}
              onScanUpdated={upsertScan}
              onNeedProfile={() => changeTab('details')}
            />
          </div>
          {tab === 'scans' && (
            <ScansLibrary
              scans={scans}
              state={listState}
              onRetry={loadScans}
              onSelect={(s) => setOpenId(s.id)}
              onNewScan={() => changeTab('scan')}
            />
          )}
          {tab === 'details' && <ProfilePage onLogout={onLogout} />}
        </main>

        <TabBar tab={tab} onTabChange={changeTab} />

        {openScan && (
          <ScanDetailDialog
            key={openScan.id}
            scan={openScan}
            onRename={renameScan}
            onDelete={deleteScan}
            onClose={() => setOpenId(null)}
            onInspect={() => setInspecting(true)}
          />
        )}
        {openScan && inspecting && (
          <FullscreenImageViewer
            onClose={() => setInspecting(false)}
            originalSrc={openScan.preview_image}
            filledSrc={openScan.filled_image}
          />
        )}
        {settings.open && <EngineSettingsDialog settings={settings} />}
      </div>
    </MotionConfig>
  )
}
