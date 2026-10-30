// Bridge health for the status pill: checked on start, every BRIDGE_POLL_MS, and when Live AI is switched on.
// Only GET /health is called here; it never runs Claude, so polling spends no usage.
import { useEffect } from 'react'
import { checkBridgeHealth } from '@/ai/provider'
import { BRIDGE_POLL_MS, useAppStore } from '@/state/store'

let seq = 0

/** Check the bridge now. A slower, older check never overwrites a newer answer. */
export async function refreshBridge(): Promise<void> {
  const mine = ++seq
  const b = await checkBridgeHealth()
  if (mine === seq) useAppStore.getState().setBridge(b)
}

export function useBridgePolling() {
  useEffect(() => {
    void refreshBridge()
    // A hidden tab skips its polls and checks again as soon as it is shown.
    const timer = setInterval(() => { if (!document.hidden) void refreshBridge() }, BRIDGE_POLL_MS)
    const onShow = () => { if (!document.hidden) void refreshBridge() }
    document.addEventListener('visibilitychange', onShow)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onShow)
    }
  }, [])
}
