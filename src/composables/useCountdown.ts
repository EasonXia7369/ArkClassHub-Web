import { type Ref, onBeforeUnmount, onMounted, ref } from 'vue'

/**
 * 系统时钟驱动的倒计时 ticker。
 * 每秒重新读取 Date.now()（而不是自减计数），并对齐到整秒边界启动，
 * 因此即使页面卡顿/休眠，恢复后显示的时间依然准确。
 */
export function useNowTicker(): Ref<number> {
  const now = ref(Date.now())
  let startTimer: ReturnType<typeof setTimeout> | null = null
  let tickTimer: ReturnType<typeof setInterval> | null = null

  onMounted(() => {
    const tick = () => (now.value = Date.now())
    startTimer = setTimeout(() => {
      tick()
      tickTimer = setInterval(tick, 1000)
    }, 1000 - (Date.now() % 1000))
  })

  onBeforeUnmount(() => {
    if (startTimer) clearTimeout(startTimer)
    if (tickTimer) clearInterval(tickTimer)
  })

  return now
}

/** 解析服务端保存的 YYYY-MM-DDTHH:mm（按本地时间） */
function parseDeadline(v?: string): number | null {
  if (!v) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(v)
  if (!m) return null
  const ts = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]).getTime()
  return Number.isFinite(ts) ? ts : null
}

/** 倒计时文案：距截止 1天02:15:30 / 已截止 00:03:12 */
export function countdownText(v: string | undefined, nowMs: number): string {
  const target = parseDeadline(v)
  if (target === null) return ''
  const diff = target - nowMs
  const total = Math.floor(Math.abs(diff) / 1000)
  const days = Math.floor(total / 86400)
  const hours = Math.floor((total % 86400) / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  const clock = [hours, minutes, seconds].map((n) => String(n).padStart(2, '0')).join(':')
  const dayPart = days ? `${days}天 ` : ''
  return diff <= 0 ? `已截止 ${dayPart}${clock}` : `距截止 ${dayPart}${clock}`
}
