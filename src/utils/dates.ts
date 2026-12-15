import dayjs from 'dayjs'

export const dk = (d: Date | dayjs.Dayjs = new Date()) => dayjs(d).format('YYYY-MM-DD')

/**
 * 任意时间戳 → 北京时间（UTC+8）展示串。
 * 构建/CI（以及 Cloudflare）跑在 UTC，浏览器时区也不可控，这里统一固定 Asia/Shanghai。
 */
export function beijingTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('zh-CN', {
      timeZone: 'Asia/Shanghai',
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
  } catch {
    return ''
  }
}

export const weekdayCn = (k: string) => '周' + ['日', '一', '二', '三', '四', '五', '六'][dayjs(k).day()]

export const SLOT_LABEL: Record<string, string> = {
  morning: '早',
  noon: '中',
  evening: '晚',
}

/**
 * 考勤状态元数据。
 * icon 是 Icon.vue 的语义名（lucide）：原先用 ✓⭕□×△ 符号，
 * 手机上细笔画糊在一起、且不同字体渲染不一致，统一换成矢量图标。
 */
export const STATUS_META: Record<string, { label: string; icon: string }> = {
  present: { label: '出勤', icon: 'statusPresent' },
  leave: { label: '请假', icon: 'statusLeave' },
  late: { label: '迟到', icon: 'statusLate' },
  absent: { label: '旷课', icon: 'statusAbsent' },
  violate: { label: '违纪', icon: 'statusViolate' },
}
