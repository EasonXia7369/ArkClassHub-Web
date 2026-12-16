<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { load as yamlLoad, dump as yamlDump } from 'js-yaml'
import { get, put } from '@/api'
import { saveFile } from '@/utils/platform'
import { useClassStore } from '@/stores/class'
import Icon from '@/components/Icon.vue'

const props = defineProps<{ classId: number }>()
const store = useClassStore()

const WD = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
const MAX_PERIOD = 16
type Parity = 'all' | 'odd' | 'even'
const PARITY_TABS: Array<{ key: Parity; label: string }> = [
  { key: 'all', label: '每周' },
  { key: 'odd', label: '单周' },
  { key: 'even', label: '双周' },
]
const PARITY_LABEL: Record<Parity, string> = { all: '每周', odd: '单周', even: '双周' }

interface TimetableConfig {
  term_start?: string
  slots?: Array<{ start?: string; end?: string }>
}

const weekday = ref(1)
const parity = ref<Parity>('all')
const rows = ref<Array<{ period: number; subject: string; teacher: string }>>(
  Array.from({ length: 8 }, (_, i) => ({ period: i + 1, subject: '', teacher: '' })),
)
const loading = ref(false)
const saving = ref(false)
const toastMsg = ref('')
const loadError = ref('')

/* ---------- 作息时间表（班级级） ---------- */
const termStart = ref('')
const slots = ref<Array<{ start: string; end: string }>>([])
const configSaving = ref(false)

function parseConfig(raw: unknown): TimetableConfig {
  if (!raw || typeof raw !== 'string') return {}
  try {
    return JSON.parse(raw) ?? {}
  } catch {
    return {}
  }
}

async function loadConfig() {
  try {
    const res = await get<{ class?: { timetable_config?: string } }>(`/api/classes/${props.classId}`)
    const cfg = parseConfig(res.class?.timetable_config)
    termStart.value = cfg.term_start ?? ''
    slots.value = (cfg.slots ?? []).map((s) => ({ start: s.start ?? '', end: s.end ?? '' }))
  } catch {
    termStart.value = ''
    slots.value = []
  }
}

function ensureSlots(n: number) {
  while (slots.value.length < n) slots.value.push({ start: '', end: '' })
}

/** 节次的展示时间（如 07:50–08:30），未配置返回 '' */
function slotText(period: number) {
  const s = slots.value[period - 1]
  if (!s?.start || !s?.end) return ''
  return `${s.start}–${s.end}`
}

async function saveConfig() {
  configSaving.value = true
  try {
    await put(`/api/classes/${props.classId}/timetable-config`, {
      term_start: termStart.value,
      slots: slots.value,
    })
    toast('作息时间表已保存；课程横幅与 CSES 导出将按真实时间走')
    if (store.current) store.current.timetable_config = JSON.stringify({ term_start: termStart.value, slots: slots.value })
  } catch (e: any) {
    toast(e.message)
  } finally {
    configSaving.value = false
  }
}

function toast(msg: string) {
  toastMsg.value = msg
  setTimeout(() => (toastMsg.value = ''), 2600)
}

async function load() {
  loading.value = true
  loadError.value = ''
  try {
    const res = await get<{
      timetable: Array<{ weekday: number; period: number; week_parity: Parity; subject: string; teacher: string }>
    }>(`/api/classes/${props.classId}/timetable`)
    applyDay(
      res.timetable.filter((r) => r.weekday === weekday.value && (r.week_parity ?? 'all') === parity.value),
    )
  } catch (e: any) {
    loadError.value = e.message ?? '课表加载失败'
    rows.value = Array.from({ length: 8 }, (_, i) => ({ period: i + 1, subject: '', teacher: '' }))
  } finally {
    loading.value = false
  }
}

function applyDay(day: Array<{ period: number; subject: string; teacher: string }>) {
  const maxP = day.reduce((m, r) => Math.max(m, r.period), 8)
  const len = Math.max(8, Math.min(MAX_PERIOD, maxP))
  rows.value = Array.from({ length: len }, (_, i) => {
    const hit = day.find((r) => r.period === i + 1)
    return { period: i + 1, subject: hit?.subject ?? '', teacher: hit?.teacher ?? '' }
  })
  ensureSlots(len)
}

watch([weekday, parity, () => props.classId], load, { immediate: true })
watch(() => props.classId, loadConfig, { immediate: true })

async function save() {
  saving.value = true
  try {
    const periods = rows.value.filter((r) => r.subject.trim())
    await put(`/api/classes/${props.classId}/timetable`, {
      weekday: weekday.value,
      parity: parity.value,
      periods,
    })
    toast(`周${WD[weekday.value - 1].slice(1)}·${PARITY_LABEL[parity.value]}课表已保存（${periods.length} 节）`)
  } catch (e: any) {
    toast(e.message)
  } finally {
    saving.value = false
  }
}

function addRow() {
  if (rows.value.length < MAX_PERIOD) {
    rows.value.push({ period: rows.value.length + 1, subject: '', teacher: '' })
    ensureSlots(rows.value.length)
  }
}

const filledCount = computed(() => rows.value.filter((r) => r.subject.trim()).length)
const hasParityRows = computed(
  () => parity.value !== 'all' && filledCount.value > 0,
)

/* ---------- CSES 课表导入 / 导出 ---------- */
const csesInput = ref<HTMLInputElement | null>(null)
const csesNote = ref('')

interface CsesSchedule {
  name?: string
  enable_day?: number
  weeks?: string
  classes?: Array<{ subject?: string; start_time?: string; end_time?: string }>
}

const normTime = (t?: string) => (typeof t === 'string' && /^\d{1,2}:\d{2}/.test(t) ? t.slice(0, 5) : '')

async function onCsesFile(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (!file) return
  csesNote.value = ''
  try {
    const doc: any = yamlLoad(await file.text())
    const schedules: CsesSchedule[] = doc?.schedules ?? []
    if (!Array.isArray(schedules) || !schedules.length) {
      csesNote.value = '文件里没有 schedules 段'
      return
    }
    // subjects 段的 teacher 映射
    const teacherMap = new Map<string, string>()
    for (const s of doc?.subjects ?? []) {
      if (s?.name && s?.teacher) teacherMap.set(String(s.name), String(s.teacher))
    }

    // 按（星期 × 周制）分组；period = classes 数组下标（空科目也占位，保证时间格对齐）
    const byKey = new Map<string, CsesSchedule>()
    for (const sch of schedules) {
      const day = Number(sch.enable_day)
      if (!day || day < 1 || day > 7) continue
      const weeks = sch.weeks === 'odd' || sch.weeks === 'even' ? sch.weeks : 'all'
      const key = `${day}|${weeks}`
      if (!byKey.has(key)) byKey.set(key, sch)
    }
    if (!byKey.size) {
      csesNote.value = '没有可导入的课表'
      return
    }

    // 作息时间表：取各组同一序号里第一个非空时间（全周时间格一致的文件即得到完整格）
    const maxLen = Math.max(...[...byKey.values()].map((s) => s.classes?.length ?? 0), 0)
    ensureSlots(Math.min(maxLen, MAX_PERIOD))
    let timeFilled = 0
    for (let i = 0; i < Math.min(maxLen, MAX_PERIOD); i++) {
      if (slots.value[i].start && slots.value[i].end) continue
      for (const sch of byKey.values()) {
        const st = normTime(sch.classes?.[i]?.start_time)
        const en = normTime(sch.classes?.[i]?.end_time)
        if (st && en) {
          slots.value[i] = { start: st, end: en }
          timeFilled++
          break
        }
      }
    }

    // 按组提交（每组一次 PUT）
    let groups = 0
    let periods = 0
    for (const [key, sch] of [...byKey.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      const [dayStr, weeks] = key.split('|')
      const list = (sch.classes ?? []).slice(0, MAX_PERIOD)
      const payload = list
        .map((cl, i) => ({
          period: i + 1,
          subject: String(cl.subject ?? '').trim().slice(0, 8),
          teacher: (teacherMap.get(String(cl.subject ?? '').trim()) ?? '').slice(0, 12),
        }))
        .filter((p) => p.subject)
      await put(`/api/classes/${props.classId}/timetable`, {
        weekday: Number(dayStr),
        parity: weeks,
        periods: payload,
      })
      groups++
      periods += payload.length
    }

    // 作息时间表一并落库（term_start 保留现有值，CSES 不含学期信息）
    if (timeFilled > 0) {
      await put(`/api/classes/${props.classId}/timetable-config`, {
        term_start: termStart.value,
        slots: slots.value,
      })
      if (store.current) store.current.timetable_config = JSON.stringify({ term_start: termStart.value, slots: slots.value })
    }

    let note = `已导入 ${groups} 组课表 / ${periods} 节课程`
    if (timeFilled > 0) note += `；作息时间表已回填 ${timeFilled} 节`
    const parityGroups = [...byKey.keys()].filter((k) => k.endsWith('|odd') || k.endsWith('|even')).length
    if (parityGroups) note += `；含单双周 ${parityGroups} 组`
    note += `。学期开始日期（单双周基准）需在下方自行配置`
    csesNote.value = note
    toast(note)
    load()
    loadConfig()
  } catch (err: any) {
    csesNote.value = '导入失败：' + (err.message ?? '不是有效的 YAML 文件')
  } finally {
    ;(e.target as HTMLInputElement).value = ''
  }
}

async function exportCses() {
  try {
    const res = await get<{
      timetable: Array<{ weekday: number; period: number; week_parity: Parity; subject: string; teacher: string }>
    }>(`/api/classes/${props.classId}/timetable`)
    const rowsAll = res.timetable
    if (!rowsAll.length) {
      csesNote.value = '课表为空，先保存课表再导出'
      return
    }
    const subjects = [...new Set(rowsAll.map((r) => r.subject))].map((name) => {
      const hit = rowsAll.find((r) => r.subject === name && r.teacher)
      return { name, simplified_name: name.slice(0, 1), teacher: hit?.teacher ?? undefined, room: '' }
    })
    // period → 时间：优先作息时间表，未配置回落推算口径
    const fallbackTime = (period: number) => {
      const start = 8 * 60 + (period - 1) * 50
      const fmt = (min: number) =>
        `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}:00`
      return { start_time: fmt(start), end_time: fmt(start + 40) }
    }
    const timeOf = (period: number) => {
      const s = slots.value[period - 1]
      if (s?.start && s?.end) return { start_time: `${s.start}:00`, end_time: `${s.end}:00` }
      return fallbackTime(period)
    }
    const maxSlot = Math.max(slots.value.length, ...rowsAll.map((r) => r.period))
    const schedules = [1, 2, 3, 4, 5, 6, 7].flatMap((wd) =>
      (['all', 'odd', 'even'] as Parity[])
        .map((p) => {
          const day = rowsAll.filter((r) => r.weekday === wd && (r.week_parity ?? 'all') === p)
          if (!day.length) return null
          const classes = Array.from({ length: Math.max(maxSlot, day.reduce((m, r) => Math.max(m, r.period), 0)) }, (_, i) => {
            const hit = day.find((r) => r.period === i + 1)
            return { subject: hit?.subject ?? '', ...timeOf(i + 1) }
          })
          const suffix = p === 'all' ? '' : p === 'odd' ? '·单周' : '·双周'
          return {
            name: `星期${'一二三四五六日'[wd - 1]}${suffix}`,
            enable_day: wd,
            weeks: p,
            classes,
          }
        })
        .filter((s): s is NonNullable<typeof s> => s !== null),
    )
    const doc = { version: 1, subjects, schedules }
    const blob = new Blob(['# 班级中心导出 · CSES v1\n' + yamlDump(doc)], { type: 'text/yaml' })
    await saveFile(`课表_${store.current?.name ?? 'class'}.yaml`, blob)
    csesNote.value = slots.value.some((s) => s.start && s.end)
      ? '已导出 CSES YAML（时间来自班级作息时间表）'
      : '已导出 CSES YAML（未配置作息时间表，时间按 08:00 起 + 40+10 推算）'
  } catch (err: any) {
    csesNote.value = '导出失败：' + (err.message ?? '')
  }
}
</script>

<template>
  <div class="glass pad">
    <div class="daybar">
      <button
        v-for="(d, i) in WD"
        :key="d"
        class="gmini day-btn"
        :class="{ on: weekday === i + 1 }"
        @click="weekday = i + 1"
      >
        {{ d }}
      </button>
      <span class="parity-sep"></span>
      <button
        v-for="p in PARITY_TABS"
        :key="p.key"
        class="gmini day-btn parity"
        :class="{ on: parity === p.key }"
        @click="parity = p.key"
      >
        {{ p.label }}
      </button>
      <span class="foot-note" style="margin-left: auto">
        {{ filledCount }} 节<span v-if="hasParityRows" class="parity-hint">（{{ PARITY_LABEL[parity] }}专属）</span>
      </span>
    </div>

    <div v-if="loading" class="empty">加载中…</div>
    <div v-if="loadError" class="err" style="margin-bottom: 10px">{{ loadError }}（请确认后端已启动且迁移已应用）</div>
    <div v-else class="rows">
      <div v-for="(r, i) in rows" :key="r.period" class="row">
        <span class="period num">{{ r.period }}</span>
        <span class="slot-time num" :class="{ off: !slotText(r.period) }">{{ slotText(r.period) || '未配时间' }}</span>
        <input v-model="r.subject" class="ginput" placeholder="科目（留空 = 无课）" maxlength="8" />
        <input v-model="r.teacher" class="ginput" placeholder="任课老师（可选）" maxlength="12" />
        <button v-if="i === rows.length - 1 && rows.length < MAX_PERIOD" class="gmini" @click="addRow">
          ＋节
        </button>
      </div>
    </div>

    <div class="acts">
      <button class="gbtn primary" :disabled="saving" @click="save">
        <Icon name="check" :size="15" /> 保存周{{ WD[weekday - 1].slice(1) }}·{{ PARITY_LABEL[parity] }}课表
      </button>
    </div>
    <p class="foot-note" style="margin: 8px 2px 0">
      科目留空即视为无课；单/双周行只覆盖当周，同一节次未单独配置时回落「每周」行。保存后大板「今日课程」与课程横幅同步使用。
    </p>

    <div class="cses-box">
      <h3 class="sec-title">作息时间表</h3>
      <p class="foot-note" style="margin: 0 0 10px">
        每节次的起止时间（全周共用）；课程横幅、放学判定与 CSES 导出都按它走。<b>学期开始日期</b>用于判定单双周：
        该日期所在周记为第 1 周（单周），不填则单双周课表不会生效。
      </p>
      <div class="cfg-bar">
        <label class="cfg-field">
          <span>学期开始日期</span>
          <input v-model="termStart" type="date" class="ginput cfg-date" />
        </label>
        <button class="gbtn primary" :disabled="configSaving" @click="saveConfig">
          <Icon name="check" :size="15" /> 保存作息
        </button>
      </div>
      <div class="slots">
        <div v-for="(s, i) in slots" :key="i" class="row">
          <span class="period num">{{ i + 1 }}</span>
          <input v-model="s.start" type="time" class="ginput time-input" />
          <span class="dash">–</span>
          <input v-model="s.end" type="time" class="ginput time-input" />
        </div>
        <p v-if="!slots.length" class="foot-note" style="margin: 4px 2px">尚未配置；点上方「＋节」或导入 CSES 后自动生成。</p>
      </div>
    </div>

    <div class="cses-box">
      <h3 class="sec-title">CSES 课表互通</h3>
      <p class="foot-note" style="margin: 0 0 10px">
        支持导入/导出 <b>CSES v1</b> 通用课表格式（.yml/.yaml，兼容 ClassIsland 等软件）。
        导入按（星期 × 周制）整组覆盖，并自动回填作息时间表；导出带单双周与真实时间。
      </p>
      <input ref="csesInput" type="file" accept=".yml,.yaml" hidden @change="onCsesFile" />
      <div class="acts" style="justify-content: flex-start; margin-top: 0">
        <button class="gbtn" @click="csesInput?.click()"><Icon name="upload" :size="15" /> 导入 CSES 文件</button>
        <button class="gbtn" @click="exportCses"><Icon name="download" :size="15" /> 导出 CSES 文件</button>
      </div>
      <p v-if="csesNote" class="foot-note" style="margin: 8px 0 0">{{ csesNote }}</p>
    </div>
  </div>

  <div v-if="toastMsg" class="gtoast">{{ toastMsg }}</div>
</template>

<style scoped>
.pad {
  padding: 16px 18px;
}
.daybar {
  display: flex;
  gap: 6px;
  align-items: center;
  margin-bottom: 12px;
  flex-wrap: wrap;
}
.day-btn.on {
  background: var(--primary-soft);
  color: var(--primary);
  border-color: var(--primary);
}
.parity-sep {
  width: 1px;
  height: 18px;
  background: var(--line);
  margin: 0 4px;
}
.parity-hint {
  color: var(--muted);
}
.rows {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.row {
  display: flex;
  gap: 8px;
  align-items: center;
}
.period {
  width: 30px;
  height: 36px;
  display: grid;
  place-items: center;
  border-radius: var(--radius-sm);
  background: var(--field);
  color: var(--muted);
  font-weight: 600;
  flex: none;
}
.slot-time {
  width: 92px;
  flex: none;
  font-size: 12px;
  color: var(--muted);
  text-align: center;
  background: var(--field);
  border-radius: 8px;
  padding: 6px 4px;
}
.slot-time.off {
  color: var(--faint);
  font-size: 11px;
}
.row .ginput:nth-of-type(1) {
  flex: 1;
}
.row .ginput:nth-of-type(2) {
  width: 160px;
  min-width: 96px;
  flex: 1.2;
}
.acts {
  margin-top: 14px;
  display: flex;
  justify-content: flex-end;
}
.cses-box {
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px dashed var(--line);
}
.cfg-bar {
  display: flex;
  gap: 10px;
  align-items: flex-end;
  flex-wrap: wrap;
  margin-bottom: 10px;
}
.cfg-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12.5px;
  color: var(--muted);
}
.cfg-date {
  width: 160px;
}
.slots {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 260px;
  overflow-y: auto;
  padding-right: 4px;
}
.slots .row {
  max-width: 320px;
}
.time-input {
  width: 110px;
  flex: none;
}
.dash {
  color: var(--faint);
}
@media (max-width: 640px) {
  .row {
    flex-wrap: wrap;
  }
  .row .ginput:nth-of-type(2) {
    width: 120px;
  }
}
</style>
