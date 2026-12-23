import { useEffect, useRef } from 'react'

/**
 * Android back button / gesture support. Each active handler owns one history
 * entry; Back pops the newest one and runs it. Entries are reconciled on the
 * next task so a screen that closes while another opens nets out to nothing.
 */
type Handler = { run: () => void }

const stack: Handler[] = []
let armed = 0
let unwinding = false
let timer: number | undefined

function sync() {
  timer = undefined
  if (unwinding) return
  while (armed < stack.length) {
    armed += 1
    history.pushState({ snappyDepth: armed }, '')
  }
  if (armed > stack.length) {
    unwinding = true
    history.go(stack.length - armed)
  }
}

function schedule() {
  timer ??= window.setTimeout(sync, 0)
}

window.addEventListener('popstate', (e) => {
  const depth = (e.state as { snappyDepth?: number } | null)?.snappyDepth ?? 0
  const popped = armed - depth
  armed = depth
  if (unwinding) unwinding = false
  else [...stack].reverse().slice(0, Math.max(0, popped)).forEach((h) => h.run())
  schedule()
})

export function useBackHandler(active: boolean, onBack: () => void) {
  const latest = useRef(onBack)
  useEffect(() => {
    latest.current = onBack
  })

  useEffect(() => {
    if (!active) return
    const handler: Handler = { run: () => latest.current() }
    stack.push(handler)
    schedule()
    return () => {
      stack.splice(stack.indexOf(handler), 1)
      schedule()
    }
  }, [active])
}
