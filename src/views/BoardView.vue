<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import dayjs from 'dayjs'
import { useIntervalFn } from '@vueuse/core'
import { get, post, put } from '@/api'
import { useAuthStore } from '@/stores/auth'
import { useChatStore } from '@/stores/chat'
import QRCode from 'qrcode'

import { useClassStore } from '@/stores/class'
import { dk } from '@/utils/dates'
import { useEscClose } from '@/composables/useEscClose'
import { weatherOf, windDirOf, windLevelOf, type Weather, type Alarm } from '@/composables/useWeather'
import { parentLinkOf } from '@/utils/publicOrigin'
import Icon from '@/components/Icon.vue'

const router = useRouter()
const auth = useAuthStore()
const chat = useChatStore()
const store = useClassStore()

const isStudent = computed(() => auth.user?.role === 'student')
const isAdmin = computed(() => auth.user?.role === 'admin')

/* ---------- 大板自适应缩放：仅缩放 .board 内容（基准 1280 设计宽度） ----------
 * 用 transform: scale + 宽度补偿（width = 100%/f），纯渲染级缩放：
 * 布局计算在未缩放坐标系完成，无 CSS zoom 的布局舍入缺失问题；
 * 侧栏/顶栏/其他页面完全不受影响。origin 左上，宽补偿后视觉宽恰铺满视口。
 */
const BOARD_BASE = 1280
const boardScaleOn = ref(localStorage.getItem('ark-board-scale') !== '0')
const boardZoom = ref(1)
let scaleTimer: ReturnType<typeof setTimeout> | null = null

const boardStyle = computed(() => {
  const f = boardZoom.value
  return {
    transform: `scale(${f})`,
    width: `${100 / f}%`,
  }
})

function applyBoardScale() {
  if (!boardScaleOn.value) {
    boardZoom.value = 1
    return
  }
  const target = Math.min(3, Math.max(0.55, window.innerWidth / BOARD_BASE))
  if (Math.abs(target - boardZoom.value) < 0.02) return
  boardZoom.value = target
}

function scheduleBoardScale() {
  if (scaleTimer) clearTimeout(scaleTimer)
  scaleTimer = setTimeout(applyBoardScale, 100)
}

watch(boardScaleOn, (on) => {
  localStorage.setItem('ark-board-scale', on ? '1' : '0')
  applyBoardScale()
})

// 作业墙实际宽度：用于按内容长度计算每张卡片占几列、字号多大
const wallEl = ref<HTMLElement | null>(null)
const wallWidth = ref(0)
let wallObserver: ResizeObserver | null = null

onMounted(() => {
  window.addEventListener('resize', scheduleBoardScale)
  applyBoardScale()
  if (wallEl.value) {
    wallObserver = new ResizeObserver((entries) => {
      wallWidth.value = entries[0]?.contentRect.width ?? 0
      measureCards()
    })
    wallObserver.observe(wallEl.value)
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', scheduleBoardScale)
  wallObserver?.disconnect()
})

/* ---------- 大时钟 ---------- */
const now = ref(dayjs())
useIntervalFn(() => (now.value = dayjs()), 1000)
const clockHM = computed(() => now.value.format('HH:mm'))
const clockSS = computed(() => now.value.format('ss'))
const dateLine = computed(
  () => `${now.value.format('YYYY年M月D日')} 星期${'一二三四五六日'[now.value.day() === 0 ? 6 : now.value.day() - 1]}`,
)
const dayPart = computed(() => {
  const h = now.value.hour()
  if (h < 8) return '早晨'
  if (h < 12) return '上午'
  if (h < 14) return '中午'
  if (h < 18) return '下午'
  return '晚上'
})

/* ---------- 每日寄语 ---------- */
const QUOTES = [
  { text: '八月长江万里晴，千帆一道带风轻。', author: '崔季卿《晴江秋望》' },
  { text: '长风破浪会有时，直挂云帆济沧海。', author: '李白《行路难》' },
  { text: '黑发不知勤学早，白首方悔读书迟。', author: '颜真卿《劝学》' },
  { text: '纸上得来终觉浅，绝知此事要躬行。', author: '陆游《冬夜读书示子聿》' },
  { text: '问渠那得清如许？为有源头活水来。', author: '朱熹《观书有感》' },
  { text: '千磨万击还坚劲，任尔东西南北风。', author: '郑燮《竹石》' },
  { text: '少年易老学难成，一寸光阴不可轻。', author: '朱熹《劝学诗》' },
  { text: '不畏浮云遮望眼，自缘身在最高层。', author: '王安石《登飞来峰》' },
  { text: '会当凌绝顶，一览众山小。', author: '杜甫《望岳》' },
  { text: '宝剑锋从磨砺出，梅花香自苦寒来。', author: '《警世贤文》' },
  { text: '海阔凭鱼跃，天高任鸟飞。', author: '《古今诗话》' },
  { text: '三更灯火五更鸡，正是男儿读书时。', author: '颜真卿《劝学》' },
  { text: '随风潜入夜，润物细无声。', author: '杜甫《春夜喜雨》' },
  { text: '山重水复疑无路，柳暗花明又一村。', author: '陆游《游山西村》' },
  { text: '欲穷千里目，更上一层楼。', author: '王之涣《登鹳雀楼》' },
  { text: '沉舟侧畔千帆过，病树前头万木春。', author: '刘禹锡《酬乐天扬州初逢席上见赠》' },
  { text: '博观而约取，厚积而薄发。', author: '苏轼《稼说送张琥》' },
  { text: '旧书不厌百回读，熟读精思子自知。', author: '苏轼《送安惇秀才失解西归》' },
  { text: '莫愁前路无知己，天下谁人不识君。', author: '高适《别董大》' },
  { text: '天生我材必有用，千金散尽还复来。', author: '李白《将进酒》' },
  { text: '路漫漫其修远兮，吾将上下而求索。', author: '屈原《离骚》' },
  { text: '位卑未敢忘忧国，事定犹须待阖棺。', author: '陆游《病起书怀》' },
  { text: '书山有路勤为径，学海无涯苦作舟。', author: '韩愈' },
  { text: '业精于勤，荒于嬉；行成于思，毁于随。', author: '韩愈《进学解》' },
  { text: '绳锯木断，水滴石穿。', author: '《汉书》' },
  { text: '流水不争先，争的是滔滔不绝。', author: '《道德经》衍语' },
  { text: '千淘万漉虽辛苦，吹尽狂沙始到金。', author: '刘禹锡《浪淘沙》' },
  { text: '劝君莫惜金缕衣，劝君惜取少年时。', author: '杜秋娘《金缕衣》' },
]
const quoteCfg = computed(() => {
  let cfg: any = store.current?.quote_config
  if (typeof cfg === 'string') {
    try {
      cfg = JSON.parse(cfg)
    } catch {
      cfg = null
    }
  }
  return cfg
})

/** 切换周期（分钟）：0 = 每天一条；下限 5，与服务端校验一致。内置句子与一言接口都支持 */
const quoteRefreshMinutes = computed(() => {
  const cfg = quoteCfg.value
  const m = Number(cfg?.refresh_minutes) || 0
  return m >= 5 ? Math.min(1440, m) : 0
})

/** 当前轮换桶：按天用日期串；按分钟用时间窗口序号（随大板时钟到点自动换句） */
const quoteBucket = computed(() => {
  const m = quoteRefreshMinutes.value
  if (!m) return today
  return Math.floor(now.value.valueOf() / (m * 60000))
})

/** 内置句子：老师自定义列表优先（按切换周期轮换），留空则用默认 28 条 */
const builtinQuote = computed(() => {
  const cfg = quoteCfg.value
  const custom = Array.isArray(cfg?.lines) ? cfg.lines.filter((x: any) => x?.text?.trim()) : []
  const pool = custom.length ? custom : QUOTES
  const seed = String(quoteBucket.value)
  let h = 0
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0
  return pool[h % pool.length] ?? QUOTES[0]
})

/* 一言接口：班级配置了 hitokoto 来源时，按分类拉取，按配置的切换周期轮换（本机缓存） */
const HITOKOTO_URL = 'https://v1.hitokoto.cn/'
const hitokoto = ref<{ text: string; author: string } | null>(null)
const quote = computed(() => hitokoto.value ?? builtinQuote.value)

const quoteFingerprint = computed(() => {
  const cfg = quoteCfg.value
  return (cfg?.cats ?? []).slice().sort().join('') + '-' + (cfg?.max_length ?? 30) + '-' + quoteRefreshMinutes.value
})

async function loadQuote() {
  hitokoto.value = null
  const cfg = quoteCfg.value
  if (!cfg || cfg.source !== 'hitokoto' || !store.current) return
  const cacheKey = `ark-hitokoto-${store.current.id}-${quoteBucket.value}-${quoteFingerprint.value}`
  // 清掉旧周期/旧配置的缓存
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const k = localStorage.key(i)
    if (k?.startsWith('ark-hitokoto-') && k !== cacheKey) localStorage.removeItem(k)
  }
  const cached = localStorage.getItem(cacheKey)
  if (cached) {
    try {
      hitokoto.value = JSON.parse(cached)
      return
    } catch {
      localStorage.removeItem(cacheKey)
    }
  }
  try {
    const params = new URLSearchParams()
    for (const cat of cfg.cats ?? []) params.append('c', cat)
    params.set('max_length', String(cfg.max_length ?? 30))
    params.set('encode', 'json')
    const res = await fetch(`${HITOKOTO_URL}?${params}`)
    if (!res.ok) return
    const j = await res.json()
    const q = {
      text: String(j.hitokoto ?? ''),
      author: j.from ? `${j.from_who ? j.from_who + ' ' : ''}「${j.from}」` : (j.from_who ?? '一言'),
    }
    if (!q.text) return
    hitokoto.value = q
    localStorage.setItem(cacheKey, JSON.stringify(q))
  } catch {
    /* 拉取失败静默回退内置诗词 */
  }
}

/* ---------- 数据 ---------- */
const today = dk()
/** 大板回溯最近 7 天作业：往日作业保留到其截止时间过后才消失 */
const boardFrom = dayjs().subtract(6, 'day').format('YYYY-MM-DD')
type BoardTask = { day: string; subject: string; content: string; due_at: string }
type BoardRecord = { day: string; subject: string; item_no: number; title: string; missing: number[] }
const tasks = ref<BoardTask[]>([])
const hwRecords = ref<BoardRecord[]>([])
/** 当天生日（大板右上角独立卡：无寿星不显示，多人共同显示） */
const birthdays = ref<string[]>([])
const birthdayWish = ref('')
/** 天气（未配置城市或请求失败时为 null） */
const weather = ref<Weather | null>(null)
/** 气象预警（与天气同接口返回，单独每 10 分钟刷新） */
const alarms = ref<Alarm[]>([])
/** 祝福语展开全文（点击卡片切换；跨天重置） */
const wishExpanded = ref(false)
/** 实时日期（随大板时钟跨零点更新，用于生日卡当天判定与自动恢复） */
const liveToday = computed(() => now.value.format('YYYY-MM-DD'))
let loadedBirthdayDay = ''
const attendance = ref<Array<{ student_id: number; slot: string; status: string; note: string }>>([])
const duty = ref<Array<{ student_id: number; name: string; role: string }>>([])
const periods = ref<Array<{ period: number; subject: string; teacher: string }>>([])

const slot = computed(() => {
  const h = now.value.hour()
  if (h < 12) return 'morning'
  if (h < 17) return 'noon'
  return 'evening'
})
const slotLabel = computed(() => ({ morning: '早', noon: '中', evening: '晚' })[slot.value])

/* ---------- 课程横幅（ClassIsland 式通栏） ---------- */
/** 作息推算兜底：第 1 节 08:00 起、每节 40 分钟 + 10 分钟课间（与 CSES 导出口径一致） */
const FALLBACK_START_MIN = 8 * 60
const FALLBACK_LEN_MIN = 40
const FALLBACK_STEP_MIN = 50
/** 班级作息时间表（timetable_config.slots 按节次序号取用）；未配置的节次回落推算口径 */
const ttCfg = computed<{ slots?: Array<{ start?: string; end?: string }>; term_start?: string }>(() => {
  const raw = store.current?.timetable_config
  if (typeof raw === 'string' && raw) {
    try {
      return JSON.parse(raw) ?? {}
    } catch {
      return {}
    }
  }
  return {}
})
const periodSec = (p: number): { start: number; end: number } => {
  const s = ttCfg.value.slots?.[p - 1]
  const m1 = /^(\d{1,2}):(\d{2})/.exec(s?.start ?? '')
  const m2 = /^(\d{1,2}):(\d{2})/.exec(s?.end ?? '')
  if (m1 && m2) {
    return { start: (+m1[1] * 60 + +m1[2]) * 60, end: (+m2[1] * 60 + +m2[2]) * 60 }
  }
  const start = (FALLBACK_START_MIN + (p - 1) * FALLBACK_STEP_MIN) * 60
  return { start, end: start + FALLBACK_LEN_MIN * 60 }
}
const periodStartSec = (p: number) => periodSec(p).start
const periodEndSec = (p: number) => periodSec(p).end
const fmtMin = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

type LessonBannerState = {
  kind: 'upcoming' | 'inClass' | 'break'
  chip: string
  title: string
  teacher: string
  right: string
  /** 0~1；null 不显示进度条 */
  progress: number | null
  note: string
}

const lessonBanner = computed<LessonBannerState | null>(() => {
  const list = periods.value
    .filter((p) => p.subject.trim())
    .slice()
    .sort((a, b) => a.period - b.period)
  if (!list.length) return null
  const daySecs = now.value.diff(now.value.startOf('day'), 'second')
  const first = list[0]
  const last = list[list.length - 1]
  // 放学后整条隐藏；当天无课也隐藏
  if (daySecs >= periodEndSec(last.period)) return null
  const total = list.length
  const schoolEnd = fmtMin(periodEndSec(last.period) / 60)
  const teacherOf = (p?: { teacher: string }) => (p?.teacher ?? '').trim()

  // 放学前：即将上课（第一节前）
  if (daySecs < periodStartSec(first.period)) {
    const remainMin = Math.ceil((periodStartSec(first.period) - daySecs) / 60)
    // 开课前 30 分钟起，进度条从 0 向 1 逼近
    const progress = Math.min(1, Math.max(0, (daySecs - (periodStartSec(first.period) - 30 * 60)) / (30 * 60)))
    return {
      kind: 'upcoming',
      chip: '即将上课',
      title: `第一节 · ${first.subject}`,
      teacher: teacherOf(first),
      right: `${remainMin} 分钟后上课 · ${fmtMin(periodStartSec(first.period) / 60)}`,
      progress,
      note: `今天共 ${total} 节课 · ${schoolEnd} 放学`,
    }
  }

  const cur = list.find((p) => daySecs >= periodStartSec(p.period) && daySecs < periodEndSec(p.period))
  const next = list.find((p) => periodStartSec(p.period) > daySecs)

  // 上课中：当前课程 + 进度条 + 下节预告
  if (cur) {
    const remainMin = Math.ceil((periodEndSec(cur.period) - daySecs) / 60)
    const lenSec = Math.max(1, periodEndSec(cur.period) - periodStartSec(cur.period))
    const progress = Math.min(1, Math.max(0, (daySecs - periodStartSec(cur.period)) / lenSec))
    const nt = teacherOf(next)
    return {
      kind: 'inClass',
      chip: `第 ${cur.period} 节`,
      title: cur.subject,
      teacher: teacherOf(cur),
      right: `还剩 ${remainMin} 分钟 · ${fmtMin(periodEndSec(cur.period) / 60)} 下课`,
      progress,
      note: next
        ? `下节 ${fmtMin(periodStartSec(next.period) / 60)} · ${next.subject}${nt ? ' · ' + nt : ''}`
        : `今天最后一节课 · ${schoolEnd} 放学`,
    }
  }

  // 课间：两节之间（间隔可能跨空节，不止 10 分钟）
  if (next) {
    const prev = [...list].reverse().find((p) => periodEndSec(p.period) <= daySecs)
    const gapStart = prev ? periodEndSec(prev.period) : periodStartSec(first.period)
    const gapLen = periodStartSec(next.period) - gapStart
    const remainMin = Math.ceil((periodStartSec(next.period) - daySecs) / 60)
    const nt = teacherOf(next)
    return {
      kind: 'break',
      chip: '课间',
      title: `下节 · ${next.subject}`,
      teacher: nt,
      right: `${remainMin} 分钟后上课 · ${fmtMin(periodStartSec(next.period) / 60)}`,
      progress: gapLen > 0 ? Math.min(1, Math.max(0, (daySecs - gapStart) / gapLen)) : null,
      note: `第 ${next.period} 节 · 今天共 ${total} 节课 · ${schoolEnd} 放学`,
    }
  }
  return null
})

const activeStudents = computed(() => store.students.filter((s) => s.active))

/** 当前时段概况：只统计当前时段的考勤，人名去重；请假/旷课不计实到，迟到算到勤 */
const todaySummary = computed(() => {
  const lists = { leave: [] as string[], absent: [] as string[], late: [] as string[], violate: [] as string[] }
  const ids = new Set<string>()
  const nameOf = (sid: number) => activeStudents.value.find((s) => s.id === sid)?.name ?? `#${sid}`
  for (const a of attendance.value) {
    if (a.slot !== slot.value) continue
    if (a.status in lists && !ids.has(`${a.status}|${a.student_id}`)) {
      ids.add(`${a.status}|${a.student_id}`)
      lists[a.status as keyof typeof lists].push(nameOf(a.student_id))
    }
  }
  const notIn = [...new Set([...lists.leave, ...lists.absent])]
  return {
    total: activeStudents.value.length,
    real: activeStudents.value.length - notIn.length,
    leave: lists.leave,
    absent: lists.absent,
    late: lists.late,
    violate: lists.violate,
    slots: [slot.value],
  }
})
const shouldCome = computed(() => todaySummary.value.total)
const actuallyCame = computed(() => todaySummary.value.real)

const summarySlotsLabel = computed(() =>
  todaySummary.value.slots.map((s) => ({ morning: '早', noon: '中', evening: '晚' })[s]).join('/') + '时段',
)
const hasExceptionNames = computed(
  () =>
    todaySummary.value.leave.length ||
    todaySummary.value.absent.length ||
    todaySummary.value.late.length ||
    todaySummary.value.violate.length,
)

async function load() {
  if (!store.current) return
  const cid = store.current.id
  const [t, a, d, tt, hr, bd, wt] = await Promise.all([
    get<any>(`/api/classes/${cid}/hw-tasks?from=${boardFrom}&to=${today}`),
    get<any>(`/api/classes/${cid}/attendance?day=${today}`),
    get<any>(`/api/classes/${cid}/duty/today`),
    get<any>(`/api/classes/${cid}/timetable/today`),
    get<any>(`/api/classes/${cid}/hw-records?from=${boardFrom}&to=${today}`),
    // 辅助请求失败不应阻塞整页数据（如旧版后端没有这些接口）
    get<any>(`/api/classes/${cid}/birthdays/today?day=${liveToday.value}`).catch(() => ({ names: [] })),
    get<any>(`/api/classes/${cid}/weather`).catch(() => ({ weather: null })),
  ])
  tasks.value = t.tasks
  attendance.value = a.records
  duty.value = d.members
  periods.value = tt.periods
  hwRecords.value = (hr.records ?? []).filter((r: any) => !r.deleted)
  weather.value = wt.weather ?? null
  alarms.value = wt.alarms ?? []
  // 跨天（含过了零点）重置祝福展开态，当日有寿星则重新取祝福
  if (loadedBirthdayDay && loadedBirthdayDay !== today) wishExpanded.value = false
  loadedBirthdayDay = today
  birthdays.value = bd.names ?? []
  if (birthdays.value.length) loadBirthdayWish()
  else birthdayWish.value = ''
}

/** 天气与预警单独每 10 分钟刷新，不影响其它大板数据 */
async function refreshWeather() {
  if (!store.current) return
  try {
    const res = await get<{ weather?: Weather | null; alarms?: Alarm[] }>(
      `/api/classes/${store.current.id}/weather`,
    )
    weather.value = res.weather ?? null
    alarms.value = res.alarms ?? []
  } catch {
    // 刷新失败保留上次数据
  }
}
useIntervalFn(refreshWeather, 10 * 60_000, { immediate: false })

/** 生日祝福：有寿星才请求 AI，按日期+名单缓存 */
async function loadBirthdayWish() {
  if (!birthdays.value.length) return
  try {
    const res = await post<{ text?: string }>('/api/birthday/wish', {
      classId: store.current!.id,
      names: birthdays.value,
      day: liveToday.value,
    })
    birthdayWish.value = res.text ?? ''
  } catch {
    birthdayWish.value = ''
  }
}

watch(() => store.current?.id, load, { immediate: true })
// 跨零点：按新日期重新拉当天生日，无寿星则隐藏、寄语恢复全宽
watch(liveToday, () => load())
watch(() => store.current?.id, loadParentInfo, { immediate: true })
// 班级或寄语配置变化 / 轮换桶推进（切换周期到点）→ 重取一言（内置来源会被置空回退）
watch(() => [store.current?.id, store.current?.quote_config, quoteBucket.value], loadQuote, { immediate: true })
// 其他设备变更了作业/考勤/值日 → 自动重拉
watch(() => chat.refreshTick, () => load())

/* ---------- 作业卡片墙 ---------- */
  /** 卡片唯一键：日期+科目，避免同科目多天作业互相覆盖 */
  const cardKey = (t: { day: string; subject: string }) => `${t.day}|${t.subject}`

  /** 大板可见作业：今天始终显示；往日仅在截止时间未到时显示（每秒重算，到点自动消失） */
  const activeTasks = computed(() =>
    tasks.value.filter((t) => {
      if (!t.content?.trim()) return false
      if (t.day === today) return true
      if (!t.due_at) return false // 往日未设截止 → 不再展示
      const due = dayjs(t.due_at)
      return due.isValid() && due.isAfter(now.value)
    }),
  )

  // 按班级科目顺序生成卡；同科目多天各一张，今天在前
  const filledTasks = computed(() =>
    (store.current?.subjects ?? [])
      .flatMap((s) => activeTasks.value.filter((t) => t.subject === s))
      .sort((a, b) => b.day.localeCompare(a.day)),
  )
  // 空科目（今天与往日均无在展示的作业）仅老师视图可见（布置入口）
  const emptySubjects = computed(() =>
    (store.current?.subjects ?? []).filter((s) => !activeTasks.value.some((t) => t.subject === s)),
  )

  /** 往日作业的日期标注：12-07 作业 · 昨日 */
  function dayLabel(day: string): string {
    if (day === today) return ''
    const diff = now.value.startOf('day').diff(dayjs(day).startOf('day'), 'day')
    const rel = diff === 1 ? '昨日' : diff === 2 ? '前日' : `${diff}天前`
    return `${day.slice(5)} 作业 · ${rel}`
  }

  // 作业内容字号调节（一体机可自由调，记忆在本机）
  const HW_FONT_KEY = 'ark-hw-font'
  const hwFont = ref<number>(Number(localStorage.getItem(HW_FONT_KEY)) || 20)
  function setHwFont(delta: number) {
    hwFont.value = Math.min(40, Math.max(14, hwFont.value + delta))
    localStorage.setItem(HW_FONT_KEY, String(hwFont.value))
  }
  function resetHwFont() {
    hwFont.value = 20
    localStorage.removeItem(HW_FONT_KEY)
  }

  /* 作业卡自适应：字号固定用老师设的 hwFont（不随内容缩小），卡片高度随内容自然撑开。
   * 用隐藏测量层按「单列宽度」真实渲染内容，量出实际高度后决定卡片占几列（内容越多块越宽）。
   * 测量层宽度与卡片实际占列无关，判定稳定，不会来回震荡。 */
  const GAP = 12
  const MIN_COL = 400
  const TWO_COL_H = 200 // 单列实际高度超过 → 占两列
  const FULL_ROW_H = 420 // 仍超过 → 占满整行
  const totalCols = computed(() => {
    const w = wallWidth.value
    return w > 0 ? Math.max(1, Math.floor((w + GAP) / (MIN_COL + GAP))) : 2
  })
  const measureW = computed(() => {
    const w = wallWidth.value
    const cols = totalCols.value
    const colW = w > 0 ? (w - (cols - 1) * GAP) / cols : 460
    return Math.max(120, colW - 42) // 减去卡片左右 padding + 边框
  })
  const spanMap = reactive<Record<string, number>>({})
  const measureEl = ref<HTMLElement | null>(null)

  function measureCards() {
    nextTick(() => {
      const nodes = measureEl.value?.querySelectorAll<HTMLElement>('[data-measure]') ?? []
      for (const el of nodes) {
        const key = el.dataset.measure
        if (!key) continue
        const h = el.scrollHeight
        const wanted = h > FULL_ROW_H ? totalCols.value : h > TWO_COL_H ? Math.min(2, totalCols.value) : 1
        // 测量层宽度固定为单列，与卡片实际占列无关，不会因回退产生震荡，可直接赋值
        spanMap[key] = wanted
      }
    })
  }

  const cards = computed(() =>
    filledTasks.value.map((t) => ({ ...t, key: cardKey(t), span: spanMap[cardKey(t)] ?? 1 })),
  )

  // 仅在卡片集合/内容/字号/墙宽变化时重新测量；每秒时钟变化不应触发 DOM 测量
  const cardFingerprint = computed(() =>
    filledTasks.value.map((t) => `${cardKey(t)}:${(t.content || '').length}`).join('|'),
  )
  watch([cardFingerprint, hwFont, wallWidth], measureCards)
  // 换班后重新判定：清空旧科目的占列记录，按新内容重新测量
  watch(
    () => store.current?.id,
    () => {
      for (const key of Object.keys(spanMap)) delete spanMap[key]
      measureCards()
    },
  )

// 编辑器（老师/值日生均可）：day 为作业原日期，跨天卡片编辑不会写回今天
  const editor = ref<{ day: string; subject: string; content: string; dueAt: string; isNew: boolean } | null>(null)
function openEditor(subject: string, day = today) {
  const t = tasks.value.find((x) => x.day === day && x.subject === subject)
  const dueAt = t?.due_at ?? ''
  editor.value = { day, subject, content: t?.content ?? '', dueAt, isNew: !t }
}
async function saveTask() {
  if (!editor.value) return
  await put(`/api/classes/${store.current!.id}/hw-tasks`, {
    day: editor.value.day,
    subject: editor.value.subject,
    content: editor.value.content,
    due_at: editor.value.dueAt,
  })
  editor.value = null
  await load()
}

// 家长视图快捷入口（常驻小卡：班级码+二维码，点击放大）
  const showParent = ref(false)
  const parentLink = ref('')
  const parentQr = ref('')
  const parentCode = ref('')
  const parentQrBig = ref('')

  async function loadParentInfo() {
    if (!store.current) return
    try {
      const detail = await get('/api/classes/' + store.current.id)
      const k = detail.class?.parent_key ?? detail.parent_key ?? null
      parentCode.value = detail.class?.class_code ?? detail.class_code ?? ''
      if (k) {
        parentLink.value = parentLinkOf(k)
        parentQr.value = await QRCode.toDataURL(parentLink.value, { width: 160, margin: 1 })
        parentQrBig.value = await QRCode.toDataURL(parentLink.value, { width: 320, margin: 2 })
      } else {
        parentLink.value = ''
        parentQr.value = ''
        parentQrBig.value = ''
      }
    } catch {
      parentLink.value = ''
    }
  }

  async function openParent() {
    showParent.value = true
    if (!parentQrBig.value) await loadParentInfo()
  }

  async function genParentHere() {
    if (!store.current) return
    const res = await post('/api/classes/' + store.current.id + '/parent-link', {})
    parentLink.value = parentLinkOf(res.key)
    parentCode.value = res.code ?? parentCode.value
    parentQr.value = await QRCode.toDataURL(parentLink.value, { width: 160, margin: 1 })
    parentQrBig.value = await QRCode.toDataURL(parentLink.value, { width: 320, margin: 2 })
  }

  /** 重置班级码（弹层内；链接不受影响） */
  async function resetCodeHere() {
    if (!store.current) return
    const res = await post('/api/classes/' + store.current.id + '/class-code', {})
    parentCode.value = res.code
    toast('班级码已重置：' + res.code)
  }

  async function copyParentHere() {
    try {
      await navigator.clipboard.writeText(parentLink.value)
      toast('链接已复制')
    } catch {
      toast('复制失败，请手动选择')
    }
  }

  // 学生：点科目卡 → 快速登记未交
const missingMark = ref<{
  day: string
  subject: string
  itemNo: number
  title: string
  picked: Set<number>
} | null>(null)

/** 项序号标记：用 ① 这类圈码，比「第1项/第2项」短，不抢作业内容的位置 */
const CIRCLED = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳'
function noMark(no: number): string {
  return no >= 0 && no < CIRCLED.length ? CIRCLED[no] : `第${no + 1}项`
}

/** 上交截止时间展示：当天「今天 08:00」，跨天「12-08 08:00」 */
function dueLabel(v?: string): string {
  if (!v) return ''
  const t = dayjs(v)
  if (!t.isValid()) return ''
  const hm = t.format('HH:mm')
  const today = now.value.format('YYYY-MM-DD')
  if (t.format('YYYY-MM-DD') === today) return `今天 ${hm}`
  if (t.format('YYYY-MM-DD') === now.value.add(1, 'day').format('YYYY-MM-DD')) return `明天 ${hm}`
  return `${t.format('MM-DD')} ${hm}`
}

/** 截止状态：临近（2 小时内）橙色，已过红色，其余蓝色 */
function dueLevel(v?: string): 'normal' | 'soon' | 'overdue' {
  if (!v) return 'normal'
  const t = dayjs(v)
  if (!t.isValid()) return 'normal'
  const minutes = t.diff(now.value, 'minute')
  if (minutes < 0) return 'overdue'
  if (minutes <= 120) return 'soon'
  return 'normal'
}

/** 该科某天已有的未交记录（按项序号），用于弹窗里选是哪一项 */
const itemsOfSubject = (subject: string, day: string) =>
  hwRecords.value
    .filter((r) => r.subject === subject && r.day === day)
    .sort((a, b) => (a.item_no ?? 0) - (b.item_no ?? 0))

/** 弹窗里当前项是否已有记录（没有 = 正在新建，显示虚线「未保存」标签） */
const currentItemSaved = computed(() => {
  const m = missingMark.value
  if (!m) return true
  return itemsOfSubject(m.subject, m.day).some((r) => (r.item_no ?? 0) === m.itemNo)
})

function openMissing(subject: string, day = today) {
  const list = itemsOfSubject(subject, day)
  // 默认落在第一项（没有记录就是新建第 0 项），并带出已登记的名单
  const first = list[0]
  missingMark.value = {
    day,
    subject,
    itemNo: first?.item_no ?? 0,
    title: first?.title ?? '',
    picked: new Set(first?.missing ?? []),
  }
}

/** 弹窗里切换作业项：换成那一项的名单 */
function pickItem(n: number) {
  if (!missingMark.value) return
  const rec = itemsOfSubject(missingMark.value.subject, missingMark.value.day).find((r) => (r.item_no ?? 0) === n)
  missingMark.value = {
    ...missingMark.value,
    itemNo: n,
    title: rec?.title ?? '',
    picked: new Set(rec?.missing ?? []),
  }
}

/** 弹窗里新增一项：序号接在已有项后面，名单清空 */
function addItemInDialog() {
  if (!missingMark.value) return
  const used = itemsOfSubject(missingMark.value.subject, missingMark.value.day).map((r) => r.item_no ?? 0)
  const next = used.length ? Math.max(...used) + 1 : 0
  missingMark.value = { ...missingMark.value, itemNo: next, title: '', picked: new Set() }
}

function toggleMissing(sid: number) {
  if (!missingMark.value) return
  const next = new Set(missingMark.value.picked)
  if (next.has(sid)) next.delete(sid)
  else next.add(sid)
  missingMark.value = { ...missingMark.value, picked: next }
}
async function saveMissing() {
  if (!missingMark.value) return
  const { day, subject, itemNo, title, picked } = missingMark.value
  // 作业内容是区分同科多项的唯一依据，空着会让记录变成「未命名」
  if (!title.trim() && !itemsOfSubject(subject, day).find((r) => (r.item_no ?? 0) === itemNo)?.title) {
    toast('请先填写本项作业名称')
    return
  }
  const body: Record<string, unknown> = {
    day,
    subject,
    item_no: itemNo,
    missing: [...picked],
  }
  // 只打名单时不要用空字符串覆盖库里已有的名称
  if (title.trim()) body.title = title.trim()
  await put(`/api/classes/${store.current!.id}/hw-records`, body)
  toast(`${subject}（${title.trim() || itemsOfSubject(subject, day).find((r) => (r.item_no ?? 0) === itemNo)?.title || '未命名'}）未交名单已保存`)
  missingMark.value = null
  await load()
}


/* ---------- toast ---------- */
const toastMsg = ref('')
function toast(msg: string) {
  toastMsg.value = msg
  setTimeout(() => (toastMsg.value = ''), 2200)
}

/* ---------- Esc 关闭各弹层（逐个套在打开态上） ---------- */
useEscClose(showParent, () => (showParent.value = false))
useEscClose(editor, () => (editor.value = null))
useEscClose(missingMark, () => (missingMark.value = null))

onMounted(() => {
  if (!store.loaded) store.loadClasses().then(load).catch(() => {})
})
</script>

<template>
  <div class="board" :style="{ ...boardStyle, transformOrigin: 'top left' }">
    <div class="board-main">
      <!-- 课程横幅（ClassIsland 式通栏）：上课中/课间/即将上课；放学后与无课日整条隐藏 -->
      <div v-if="lessonBanner" class="lesson-banner" :class="'is-' + lessonBanner.kind">
        <div class="lb-top">
          <span class="lb-chip">{{ lessonBanner.chip }}</span>
          <span class="lb-subject">{{ lessonBanner.title }}</span>
          <span v-if="lessonBanner.teacher" class="lb-teacher">{{ lessonBanner.teacher }}</span>
          <span class="lb-right num">{{ lessonBanner.right }}</span>
        </div>
        <div v-if="lessonBanner.progress !== null" class="lb-bar">
          <i :style="{ width: Math.round(lessonBanner.progress * 100) + '%' }"></i>
        </div>
        <div class="lb-note">{{ lessonBanner.note }}</div>
      </div>

      <!-- 第一行：时钟 | 生日卡（有寿星才显示）| 寄语（有生日时被压缩让位） -->
      <div class="row1" :class="{ 'with-birthday': birthdays.length }">
        <div class="hero-card clock-card">
          <div class="clock num">
            {{ clockHM }}<span class="sec">:{{ clockSS }}</span>
          </div>
          <div class="clock-meta">
            <span>{{ dateLine }}</span>
            <span class="part">{{ dayPart }} · {{ slotLabel }}时段</span>
          </div>
        </div>

        <!-- 生日提醒：单开 UI，与一言完全独立；无寿星不渲染 -->
        <div v-if="birthdays.length" class="glass birthday-card" @click="wishExpanded = !wishExpanded">
          <div class="bd-head">
            <Icon name="calendar" :size="15" />
            <span>今日生日</span>
          </div>
          <div class="bd-names">
            <b v-for="n in birthdays" :key="n">{{ n }}</b>
          </div>
          <p class="bd-wish" :class="{ expanded: wishExpanded }">
            {{ birthdayWish || '祝今天的寿星生日快乐，学习进步！' }}
          </p>
          <span v-if="!wishExpanded && birthdayWish.length > 40" class="bd-more">点击展开全文</span>
        </div>

        <div class="glass quote-card">
          <Icon name="quote" :size="18" class="quote-icon" />
          <p class="quote-text">{{ quote.text }}</p>
          <p class="quote-author">{{ quote.author || '班级寄语' }}</p>
        </div>
      </div>

      <!-- 作业科目卡片墙 -->
        <div class="glass wall-card">
          <div class="sec-head">
            <h2><span class="ico-tile" style="--tile-color: var(--ico-hw); --tile-bg: var(--tile-hw-bg)"><Icon name="homework" :size="15" /></span> 今日作业</h2>
          <div class="sec-head-r" style="display: flex; align-items: center; gap: 8px">
            <span class="hint">{{ isStudent ? '作业实时展示，点卡片上的按钮登记未交或修改' : '布置后自动放大展示；点卡片按钮登记未交或修改' }}</span>
            <span class="font-adjust">
              <button
                class="gmini"
                :class="{ on: boardScaleOn }"
                :title="boardScaleOn ? '大板随窗口大小整体缩放（点击改回固定大小）' : '固定大小（点击开启随窗口自适应缩放）'"
                @click="boardScaleOn = !boardScaleOn"
              >自适应缩放</button>
            </span>
            <span class="font-adjust" title="调整作业内容字号">
              <button class="gmini" @click="setHwFont(-2)">A-</button>
              <span class="font-val">{{ hwFont }}px</span>
              <button class="gmini" @click="setHwFont(2)">A+</button>
              <button v-if="hwFont !== 20" class="gmini" @click="resetHwFont">重置</button>
            </span>
          </div>
        </div>
        <div ref="wallEl" class="wall" :style="{ '--hw-fs': hwFont + 'px' }">
          <div
            v-for="t in cards"
            :key="t.key"
            class="subject-card big"
            :style="{ '--card-span': t.span }"
          >
            <div class="big-head">
              <span class="big-head-left">
                <span class="subject-name">{{ t.subject }}</span>
                <span v-if="t.day !== today" class="day-tag">{{ dayLabel(t.day) }}</span>
                <span v-if="t.due_at" class="due-pill" :class="dueLevel(t.due_at)">
                  <Icon name="clock" :size="14" /> 上交截止 {{ dueLabel(t.due_at) }}
                </span>
              </span>
              <span class="big-acts">
                <button class="gmini" @click="openMissing(t.subject, t.day)">登记未交</button>
                <button class="gmini" @click="openEditor(t.subject, t.day)">编辑</button>
              </span>
            </div>
            <div class="subject-content big">{{ t.content }}</div>
          </div>
          <div v-if="emptySubjects.length" class="empty-row">
            <button v-for="s in emptySubjects" :key="s" class="subject-card" @click="openEditor(s)">
              <span class="subject-name">{{ s }}</span>
              <span class="subject-empty"><Icon name="plus" :size="16" /> 布置</span>
            </button>
          </div>
          <p v-if="!filledTasks.length" class="foot-note" style="margin: 0">
            今日作业待布置{{ isStudent ? '，老师布置后会实时出现在这里' : '' }}
          </p>
        </div>

        <!-- 隐藏测量层：按单列宽度、固定字号真实渲染内容，量出高度决定卡片占几列 -->
        <div
          ref="measureEl"
          class="card-measure"
          :style="{ width: measureW + 'px', '--hw-fs': hwFont + 'px' }"
          aria-hidden="true"
        >
          <div
            v-for="t in filledTasks"
            :key="cardKey(t)"
            class="subject-content big"
            :data-measure="cardKey(t)"
          >{{ t.content }}</div>
        </div>
      </div>
    </div>

    <!-- 右列：天气（未配置城市则不显示） + 出勤概况 + 值日生 -->
    <div class="board-side">
        <div v-if="weather || alarms.length" class="glass weather-card">
          <!-- 气象预警横条：红/橙/黄/蓝分级配色，无预警不显示 -->
          <div v-if="alarms.length" class="weather-alarms">
            <div v-for="(a, i) in alarms" :key="a.title + i" class="weather-alarm" :class="'alarm-' + a.level" :title="a.detail || a.title">
              <Icon name="weatherAlarm" :size="14" />
              <span class="alarm-text">{{ a.text }}</span>
              <span v-if="a.issuedAt" class="alarm-time">{{ a.issuedAt }}</span>
            </div>
          </div>
          <template v-if="weather">
            <div class="weather-main">
              <Icon :name="weatherOf(weather.code).icon" :size="36" class="weather-icon" />
              <div class="weather-temp num">{{ weather.temp }}°</div>
              <div class="weather-desc">
                <b>{{ weather.label || weatherOf(weather.code).label }}</b>
                <span>{{ weather.city }}</span>
              </div>
            </div>
            <div class="weather-metrics">
              <span><Icon name="thermometer" :size="13" /> {{ weather.low }}~{{ weather.high }}°</span>
              <span><Icon name="droplets" :size="13" /> {{ weather.precipitation }}%</span>
              <span><Icon name="wind" :size="13" /> {{ windDirOf(weather.windDir) }}风 {{ windLevelOf(weather.windSpeed) }}级</span>
            </div>
          </template>
        </div>
        <div class="glass att-card">
          <div class="sec-head">
            <h2><span class="ico-tile" style="--tile-color: var(--ico-attend); --tile-bg: var(--tile-attend-bg)"><Icon name="attendance" :size="15" /></span> 今日出勤概况</h2>
            <span class="hint">{{ summarySlotsLabel }}</span>
          </div>
        <div class="att-grid">
          <div class="att-item">
            <span class="att-num num">{{ shouldCome }}</span>
            <span class="att-label">应到</span>
          </div>
          <div class="att-item">
            <span class="att-num num c-present">{{ actuallyCame }}</span>
            <span class="att-label">实到</span>
          </div>
          <div class="att-item">
            <span class="att-num num c-leave">{{ todaySummary.leave.length }}</span>
            <span class="att-label">请假</span>
          </div>
          <div class="att-item">
            <span class="att-num num c-late">{{ todaySummary.late.length }}</span>
            <span class="att-label">迟到</span>
          </div>
          <div class="att-item">
            <span class="att-num num c-absent">{{ todaySummary.absent.length }}</span>
            <span class="att-label">旷课</span>
          </div>
          <div class="att-item">
            <span class="att-num num c-violate">{{ todaySummary.violate.length }}</span>
            <span class="att-label">违纪</span>
          </div>
        </div>
        <div v-if="hasExceptionNames" class="att-names">
          <div v-if="todaySummary.leave.length" class="name-line">
            <span class="c-leave">请假</span>{{ todaySummary.leave.join('、') }}
          </div>
          <div v-if="todaySummary.absent.length" class="name-line">
            <span class="c-absent">旷课</span>{{ todaySummary.absent.join('、') }}
          </div>
          <div v-if="todaySummary.late.length" class="name-line">
            <span class="c-late">迟到</span>{{ todaySummary.late.join('、') }}
          </div>
          <div v-if="todaySummary.violate.length" class="name-line">
            <span class="c-violate">违纪</span>{{ todaySummary.violate.join('、') }}
          </div>
        </div>
        <button v-if="!isStudent" class="gbtn" style="width: 100%" @click="router.push('/attendance')">
          去登记考勤
        </button>
        <button v-else class="gbtn primary" style="width: 100%" @click="router.push('/attendance')">
          登记本时段考勤
        </button>
      </div>

      <div class="glass tt-card">
        <div class="sec-head">
          <h2><span class="ico-tile" style="--tile-color: var(--ico-board); --tile-bg: var(--tile-board-bg)"><Icon name="calendar" :size="15" /></span> 今日课程</h2>
        </div>
        <div v-if="periods.length" class="tt-list">
          <div v-for="p in periods" :key="p.period" class="tt-row">
            <span class="tt-p num">{{ p.period }}</span>
            <b>{{ p.subject }}</b>
            <span v-if="p.teacher" class="foot-note">{{ p.teacher }}</span>
          </div>
        </div>
        <p v-else class="none">今天没有课程安排</p>
      </div>

      <div class="glass duty-card">
        <div class="sec-head">
          <h2><span class="ico-tile" style="--tile-color: var(--ico-attend); --tile-bg: var(--tile-attend-bg)"><Icon name="users" :size="15" /></span> 今日值日生</h2>
        </div>
        <div v-if="duty.length" class="duty-list">
          <span v-for="m in duty" :key="m.student_id" class="duty-tag">
            {{ m.name }}<i v-if="m.role">{{ m.role }}</i>
          </span>
        </div>
        <p v-else class="empty">今天没有安排值日</p>
        <button v-if="!isStudent" class="gmini" style="margin-top: 10px" @click="router.push('/manage')">
          调整值日表
        </button>
      </div>

      <!-- 家长入口卡：班级码 + 二维码（家长会/开放日直接拍照） -->
      <button v-if="parentQr" class="glass parent-card" @click="openParent">
        <img :src="parentQr" alt="家长入口二维码" class="parent-qr-mini" />
        <div class="parent-card-info">
          <span class="parent-card-title">家长入口</span>
          <span class="parent-card-code num">{{ parentCode || '——' }}</span>
          <span class="parent-card-hint">扫码或输码进入 · 点击放大</span>
        </div>
      </button>
    </div>
  </div>

  <!-- 家长视图二维码弹层 -->
  <Teleport to="body">
    <div v-if="showParent" class="gbackdrop" @click.self="showParent = false">
      <div class="gpop" style="text-align: center">
        <h3 class="sec-title" style="font-size: 16px">家长入口</h3>
        <p class="foot-note" style="margin: 0 0 12px">家长扫码进班，输孩子学号绑定：查 TA 的出勤、给老师留言（无需登录）。</p>
        <img v-if="parentQrBig" :src="parentQrBig" alt="家长入口二维码" style="width: min(300px, 76vw); border-radius: 12px" />
        <p v-else class="empty" style="padding: 20px 0">正在生成…</p>
        <div v-if="parentCode" class="code-banner num">{{ parentCode }}</div>
        <p class="foot-note" style="margin: 6px 0 0">家长也可打开网站首页输上面的班级码进入</p>
        <p v-if="parentLink" class="parent-link num">{{ parentLink }}</p>
        <div class="pop-acts" style="display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; margin-top: 12px">
          <button v-if="parentLink" class="gbtn" @click="copyParentHere">复制链接</button>
          <button v-if="parentCode" class="gbtn" @click="resetCodeHere">重置班级码</button>
          <button v-if="!parentLink" class="gbtn" @click="genParentHere">生成入口</button>
          <button class="gbtn primary" @click="showParent = false">完成</button>
        </div>
      </div>
    </div>
  </Teleport>

  <!-- 作业编辑器（老师/管理员） -->
  <Teleport to="body">
    <div v-if="editor" class="gbackdrop" @click.self="editor = null">
      <div class="gpop">
        <h3 class="sec-title">布置作业 · {{ editor.subject }} · {{ editor.day }}</h3>
        <textarea
          v-model="editor.content"
          class="gtextarea"
          style="width: 100%; min-height: 110px; margin-top: 8px"
          placeholder="如：《练习册》P32 第1-8题…"
          maxlength="300"
        ></textarea>
        <label class="flabel" style="margin-top: 10px">上交截止时间（可不填，支持跨天）</label>
        <div class="due-field">
          <input
            v-model="editor.dueAt"
            type="datetime-local"
            class="ginput"
            style="flex: 1"
            aria-label="上交截止时间"
          />
          <button v-if="editor.dueAt" class="gmini danger" @click="editor.dueAt = ''">清除</button>
        </div>
        <div style="display: flex; gap: 8px; justify-content: flex-end; margin-top: 12px">
          <button class="gbtn" @click="editor = null">取消</button>
          <button class="gbtn primary" @click="saveTask">保存</button>
        </div>
        <p class="foot-note" style="margin: 8px 0 0">内容清空后保存即删除该科作业。</p>
      </div>
    </div>
  </Teleport>

  <!-- 学生：快速登记未交 -->
  <Teleport to="body">
    <div v-if="missingMark" class="gbackdrop" @click.self="missingMark = null">
      <div class="gpop">
        <h3 class="sec-title">登记未交 · {{ missingMark.subject }} · {{ missingMark.day }}</h3>

        <!-- 作业项：同一天同一科可能有两项（背诵/作文），各收各的名单 -->
        <div class="miss-items">
          <button
            v-for="r in itemsOfSubject(missingMark.subject, missingMark.day)"
            :key="r.item_no ?? 0"
            class="miss-item"
            :class="{ on: missingMark.itemNo === (r.item_no ?? 0), unnamed: !r.title }"
            @click="pickItem(r.item_no ?? 0)"
          >
            <span class="miss-item-no">{{ noMark(r.item_no ?? 0) }}</span>{{ r.title || '未命名' }}
          </button>
          <button v-if="!currentItemSaved" class="miss-item on ghost" :class="{ unnamed: !missingMark.title.trim() }">
            <span class="miss-item-no">{{ noMark(missingMark.itemNo) }}</span>{{ missingMark.title || '未命名' }}
          </button>
          <button class="miss-item add" @click="addItemInDialog">＋ 新增一项</button>
        </div>

        <label class="flabel" style="margin-top: 10px">本项作业名称（必填，用于区分同科多项）</label>
        <input
          v-model="missingMark.title"
          class="ginput"
          style="width: 100%"
          maxlength="40"
          placeholder="如：背诵课文第3段 / 写作文"
        />

        <p class="foot-note" style="margin: 10px 0 0">点姓名标记未交（红色），再点取消。</p>
        <div class="miss-grid">
          <button
            v-for="s in activeStudents"
            :key="s.id"
            class="miss-stu"
            :class="{ miss: missingMark.picked.has(s.id) }"
            @click="toggleMissing(s.id)"
          >
            {{ s.name }}
          </button>
        </div>
        <div style="display: flex; gap: 8px; justify-content: flex-end; margin-top: 14px">
          <button class="gbtn" @click="missingMark = null">取消</button>
          <button class="gbtn primary" @click="saveMissing">
            保存{{ missingMark.title.trim() ? `「${missingMark.title.trim()}」` : '本项' }}（{{ missingMark.picked.size }} 人未交）
          </button>
        </div>
      </div>
    </div>
  </Teleport>

  <div v-if="toastMsg" class="gtoast">{{ toastMsg }}</div>
</template>

<style scoped>
.board {
  display: grid;
  grid-template-columns: 1fr 300px;
  gap: 16px;
  align-items: start;
  animation: board-in var(--dur-med) var(--ease-spring);
}
@keyframes board-in {
  from { transform: translateY(8px); opacity: 0; }
  to { transform: none; opacity: 1; }
}
.board-main {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}
.board-side {
  display: flex;
  flex-direction: column;
  gap: 16px;
  position: sticky;
  top: 16px;
}

/* 课程横幅（ClassIsland 式通栏） */
.lesson-banner {
  border-radius: var(--radius-sm);
  background: var(--field);
  padding: 12px 18px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.lesson-banner .lb-top {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.lesson-banner .lb-chip {
  padding: 3px 12px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 600;
  color: var(--primary);
  background: var(--primary-soft);
  white-space: nowrap;
}
.lesson-banner .lb-subject {
  font-size: 16px;
  font-weight: 600;
  color: var(--text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.lesson-banner .lb-teacher {
  font-size: 13px;
  color: var(--muted);
  white-space: nowrap;
}
.lesson-banner .lb-right {
  margin-left: auto;
  font-size: 14px;
  color: var(--text);
  white-space: nowrap;
}
.lesson-banner .lb-bar {
  height: 6px;
  border-radius: 999px;
  background: var(--line);
  overflow: hidden;
}
.lesson-banner .lb-bar i {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: var(--primary);
  transition: width 1s linear;
}
.lesson-banner .lb-note {
  font-size: 12.5px;
  color: var(--muted);
}

/* 时钟：页面主视觉 */
.row1 {
  display: grid;
  grid-template-columns: 1.15fr 1fr;
  gap: 16px;
}
.clock-card {
  padding: 26px 28px 24px;
  color: var(--on-hero);
}
.clock {
  font-size: clamp(56px, 7vw, 84px);
  font-weight: 600;
  /* line-height:1 会让大字号数字的升部/降部超出内容盒（scrollHeight > clientHeight） */
  line-height: 1.25;
  letter-spacing: -0.02em;
  color: var(--on-hero);
}
.clock .sec {
  font-size: 0.34em;
  color: var(--on-hero-soft);
  font-weight: 500;
}
.clock-meta {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
  margin-top: 14px;
  font-size: 13.5px;
  color: var(--on-hero-soft);
  flex-wrap: wrap;
}
.clock-meta .part {
  color: var(--on-hero);
  font-weight: 600;
  font-size: 13px;
}

/* 寄语 */
.quote-card {
  position: relative;
  padding: 20px 22px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-width: 0;
}
/* 生日提醒：单开 UI，时钟与寄语之间独立一张卡；有寿星时寄语让位压缩 */
.row1.with-birthday {
  grid-template-columns: 1.15fr 0.9fr 0.85fr;
}
.birthday-card {
  padding: 14px 16px;
  border-color: var(--tile-hw);
  background: linear-gradient(135deg, var(--tile-hw-bg), var(--panel-strong));
  cursor: pointer;
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-width: 0;
  /* 展开时祝福语在固定高度内滚动，不撑高整行 */
}
.bd-head {
  display: flex;
  align-items: center;
  gap: 5px;
  color: var(--tile-hw);
  font-size: 13px;
  font-weight: 700;
}
.bd-names {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 6px;
}
.bd-names b {
  font-size: 15px;
  color: var(--text);
}
.bd-wish {
  margin: 6px 0 0;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--muted);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.bd-wish.expanded {
  display: block;
  -webkit-line-clamp: unset;
  max-height: 160px;
  overflow-y: auto;
}
.bd-more {
  margin-top: 4px;
  font-size: 11px;
  color: var(--primary);
}
.quote-icon {
  color: var(--faint);
  margin-bottom: 10px;
}
.quote-text {
  margin: 0;
  font-size: 16px;
  font-weight: 500;
  line-height: 1.75;
  letter-spacing: 0.02em;
}
.quote-author {
  margin: 10px 0 0;
  font-size: 12px;
  color: var(--faint);
}

/* 作业卡片墙 */
.wall-card {
  padding: 18px 20px;
}
.sec-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 12px;
  margin-bottom: 14px;
}
.sec-head h2 {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  letter-spacing: 0.01em;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  color: var(--text);
}
.wall {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(400px, 1fr));
  gap: 12px;
  align-items: start;
}
.subject-card.big {
  grid-column: span var(--card-span, 1);
  padding: 16px 20px;
  cursor: default;
}
.subject-card.big:hover {
  background: var(--field);
  border-color: var(--line);
  transform: none;
  box-shadow: none;
}
.big-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 2px;
}
.big-acts {
  display: flex;
  gap: 6px;
}
.big-head .subject-name {
  font-size: 13px;
  color: var(--muted);
}
.font-adjust {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
}
.font-val {
  font-size: 11.5px;
  color: var(--faint);
  min-width: 34px;
  text-align: center;
  font-variant-numeric: tabular-nums;
}
.subject-content.big {
  /* 字号固定不随内容缩小；高度随内容自然撑开，不截断、不滚动 */
  display: block;
  -webkit-line-clamp: unset;
  -webkit-box-orient: initial;
  overflow: visible;
  font-size: var(--hw-fs, 20px);
  line-height: 1.7;
  color: var(--text);
  font-weight: 500;
  white-space: pre-wrap;
  word-break: break-word;
}
/* 隐藏测量层：参与渲染与布局计算，但不可见、不占位 */
.card-measure {
  position: absolute;
  left: -10000px;
  top: 0;
  visibility: hidden;
  pointer-events: none;
  z-index: -1;
}
/* 顶部时间胶囊：醒目、带状态色 */
.big-head-left {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex-wrap: wrap;
}
.big-head .subject-name {
  flex: none;
}
/* 往日作业日期标注：与当天作业区分 */
.day-tag {
  flex: none;
  padding: 4px 9px;
  border-radius: 8px;
  background: var(--field-hover);
  color: var(--muted);
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
}
.due-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-left: 4px;
  padding: 6px 14px;
  border-radius: 999px;
  font-size: 15px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  border: 1px solid transparent;
}
.due-pill.normal {
  background: var(--primary-soft);
  color: var(--primary);
  border-color: var(--primary);
}
.due-pill.soon {
  background: var(--leave-bg);
  color: var(--leave);
  border-color: var(--leave);
}
.due-pill.overdue {
  background: var(--absent-bg);
  color: var(--absent);
  border-color: var(--absent);
}
/* 编辑器里的截止快捷按钮 */
.due-field {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
}
.empty-row {
  grid-column: 1 / -1;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
@media (max-width: 1100px) {
  .wall {
    grid-template-columns: 1fr;
  }
  /* 手机/窄屏只有一列，卡片不能跨两列，否则会挤出隐式列 */
  .subject-card.big {
    grid-column: span 1;
  }
  .board-side {
    position: static;
  }
}
/* 手机端：科目名+时间胶囊独占一行，操作按钮另起一行，避免互相挤压 */
@media (max-width: 640px) {
  /* 手机端：时钟/生日/寄语改为单列堆叠，避免三列挤压（时钟截断、寄语一字一行） */
  .row1,
  .row1.with-birthday {
    grid-template-columns: 1fr;
  }
  .row1 .hero-card,
  .row1 .glass {
    min-width: 0;
  }
  /* 课程横幅：窄屏允许换行，右侧时间信息不与科目互相挤压 */
  .lesson-banner {
    padding: 10px 14px;
    gap: 6px;
  }
  .lesson-banner .lb-top {
    flex-wrap: wrap;
    row-gap: 4px;
  }
  .lesson-banner .lb-right {
    margin-left: auto;
  }
  .big-head {
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 8px;
  }
  .big-head-left {
    flex: 1 1 100%;
    gap: 6px;
  }
  .big-acts {
    flex: none;
    margin-left: auto;
  }
  .big-acts .gmini {
    white-space: nowrap;
  }
  .due-pill {
    margin-left: 0;
    padding: 5px 11px;
    font-size: 13px;
  }
}
.empty-row .subject-card {
  min-height: 0;
  padding: 10px 14px;
  flex-direction: row;
  align-items: center;
  gap: 6px;
}
.subject-card {
  text-align: left;
  font-family: inherit;
  cursor: pointer;
  border: 1px solid var(--line);
  background: var(--field);
  border-radius: var(--radius-sm);
  padding: 14px 16px;
  min-height: 78px;
  color: var(--text);
  display: flex;
  flex-direction: column;
  gap: 6px;
  transition:
    background var(--dur-fast) var(--ease-spring),
    border-color var(--dur-fast) var(--ease-spring),
    transform var(--dur-fast) var(--ease-spring),
    box-shadow var(--dur-fast) var(--ease-spring);
}
.subject-card:hover {
  background: var(--field-hover);
  border-color: var(--primary);
}
.subject-card:active {
  transform: scale(0.98);
}
.subject-name {
  font-weight: 600;
  font-size: 14px;
}
.subject-content {
  font-size: 12.5px;
  color: var(--muted);
  line-height: 1.6;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.subject-empty {
  font-size: 12px;
  color: var(--faint);
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

/* 天气卡（出勤卡上方） */
.weather-card {
  padding: 16px 18px;
}
/* 预警横条（分级配色） */
.weather-alarms {
  margin-bottom: 10px;
}
.weather-alarm {
  --alarm-fg: #eab308;
  --alarm-bg: rgba(234, 179, 8, 0.12);
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  margin-bottom: 4px;
  padding: 5px 8px;
  border-left: 3px solid var(--alarm-fg);
  border-radius: 6px;
  background: var(--alarm-bg);
  color: var(--alarm-fg);
  font-size: 12px;
  font-weight: 700;
  line-height: 1.3;
}
.weather-alarm:last-child {
  margin-bottom: 0;
}
.alarm-blue {
  --alarm-fg: #3b82f6;
  --alarm-bg: rgba(59, 130, 246, 0.12);
}
.alarm-yellow {
  --alarm-fg: #eab308;
  --alarm-bg: rgba(234, 179, 8, 0.14);
}
.alarm-orange {
  --alarm-fg: #f97316;
  --alarm-bg: rgba(249, 115, 22, 0.14);
}
.alarm-red {
  --alarm-fg: #ef4444;
  --alarm-bg: rgba(239, 68, 68, 0.14);
}
/* 浅色主题下加深文字保证对比度 */
:root:not(.dark) .alarm-blue { --alarm-fg: #1d4ed8; }
:root:not(.dark) .alarm-yellow { --alarm-fg: #a16207; }
:root:not(.dark) .alarm-orange { --alarm-fg: #c2410c; }
:root:not(.dark) .alarm-red { --alarm-fg: #b91c1c; }
.alarm-text {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.alarm-time {
  flex: none;
  font-size: 10px;
  font-weight: 500;
  opacity: 0.8;
}
.weather-main {
  display: flex;
  align-items: center;
  gap: 10px;
}
.weather-icon {
  flex: none;
  color: var(--tile-hw);
}
.weather-temp {
  font-size: 34px;
  font-weight: 700;
  line-height: 1;
  letter-spacing: -0.02em;
}
.weather-desc {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-left: auto;
  text-align: right;
}
.weather-desc b {
  font-size: 13px;
}
.weather-desc span {
  font-size: 11px;
  color: var(--faint);
}
.weather-metrics {
  display: flex;
  justify-content: space-between;
  gap: 6px;
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid var(--line-soft);
  font-size: 11.5px;
  color: var(--muted);
  flex-wrap: wrap;
}
.weather-metrics span {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  white-space: nowrap;
}
/* 出勤概况 */
.att-card,
.duty-card {
  padding: 18px 20px;
}
.att-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px 6px;
  margin: 6px 0 16px;
}
.att-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}
.att-num {
  font-size: 30px;
  font-weight: 600;
  line-height: 1.1;
  letter-spacing: -0.01em;
}
.att-label {
  font-size: 11.5px;
  color: var(--muted);
}
.c-present { color: var(--present); }
.c-leave { color: var(--leave); }
.c-late { color: var(--late); }
.c-absent { color: var(--absent); }
.c-violate { color: var(--violate); }
.att-names {
  margin: -4px 0 14px;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.name-line {
  font-size: 12.5px;
  color: var(--text);
  line-height: 1.6;
}
.name-line > span {
  font-weight: 600;
  margin-right: 6px;
}

/* 今日课程 */
.tt-card {
  padding: 18px 20px;
}
.tt-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.tt-row {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 13.5px;
  padding: 6px 10px;
  background: var(--field);
  border-radius: 8px;
}
.tt-p {
  width: 26px;
  height: 26px;
  display: grid;
  place-items: center;
  background: var(--primary-soft);
  color: var(--primary);
  border-radius: 8px;
  font-weight: 600;
  font-size: 12px;
}

.parent-card {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 18px;
  text-align: left;
  cursor: pointer;
  font-family: inherit;
  color: var(--text);
  transition: transform var(--dur-fast) var(--ease-spring);
}
.parent-card:hover {
  background: var(--field-hover);
}
.parent-card:active {
  transform: scale(0.98);
}
.parent-qr-mini {
  width: 72px;
  height: 72px;
  border-radius: 10px;
  flex: none;
  background: #fff;
  padding: 4px;
}
.parent-card-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.parent-card-title {
  font-size: 13.5px;
  font-weight: 600;
}
.parent-card-code {
  font-size: 24px;
  font-weight: 700;
  letter-spacing: 0.14em;
  color: var(--primary);
  line-height: 1.2;
}
.parent-card-hint {
  font-size: 11px;
  color: var(--faint);
}
.code-banner {
  display: inline-block;
  margin: 10px auto 0;
  padding: 8px 22px;
  border-radius: 12px;
  background: var(--primary-soft);
  color: var(--primary);
  font-size: 30px;
  font-weight: 800;
  letter-spacing: 0.22em;
}
.parent-link {
  font-size: 12.5px;
  color: var(--muted);
  word-break: break-all;
  background: var(--field);
  border-radius: 8px;
  padding: 8px 10px;
  margin: 10px 0 0;
}

/* 值日生 */
.duty-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.duty-tag {
  background: var(--primary-soft);
  color: var(--primary);
  font-size: 12.5px;
  font-weight: 600;
  padding: 5px 11px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.duty-tag i {
  font-style: normal;
  font-size: 10.5px;
  opacity: 0.75;
}

/* 学生未交登记 */
.miss-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(84px, 1fr));
  gap: 8px;
  margin-top: 10px;
}
/* 作业项选择条 */
.miss-items {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 4px;
}
.miss-item {
  padding: 7px 11px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--field);
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--muted);
  cursor: pointer;
  transition: 0.12s;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* 圈码：弱化，只当序号用 */
.miss-item-no {
  color: var(--faint);
  font-weight: 600;
  margin-right: 4px;
}
.miss-item.on .miss-item-no {
  color: var(--primary);
}
/* 未命名的项弱化，提示该给它起个名字 */
.miss-item.unnamed {
  color: var(--faint);
  font-weight: 600;
}
.miss-item small {
  font-weight: 400;
  color: var(--faint);
}
.miss-item.on {
  border-color: var(--primary);
  background: var(--primary-soft);
  color: var(--primary);
}
.miss-item.on small {
  color: var(--primary);
}
.miss-item.ghost {
  border-style: dashed;
}
.miss-item.add {
  border-style: dashed;
  color: var(--primary);
}
.miss-stu {
  padding: 10px 6px;
  border-radius: 10px;
  border: 1.5px solid var(--line);
  background: var(--field);
  font-family: inherit;
  font-size: 13.5px;
  font-weight: 500;
  color: var(--text);
  cursor: pointer;
  transition: transform var(--dur-fast) var(--ease-spring);
}
.miss-stu.miss {
  background: var(--absent-bg);
  border-color: var(--absent);
  color: var(--absent);
  font-weight: 700;
}
.miss-stu:active {
  transform: scale(0.95);
}

@media (max-width: 980px) {
  .board {
    grid-template-columns: 1fr;
  }
  .board-side {
    order: 2;
  }
  .att-grid {
    grid-template-columns: repeat(6, 1fr);
  }
}
@media (max-width: 560px) {
  .row1 {
    grid-template-columns: 1fr;
  }
  .att-grid {
    grid-template-columns: repeat(3, 1fr);
  }
  /* 窄屏说明文字让位给标题与字号调节器 */
  .sec-head .hint {
    display: none;
  }
}
</style>
