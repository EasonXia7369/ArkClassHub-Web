<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import dayjs from 'dayjs'
import { get, post, put } from '@/api'
import { useClassStore } from '@/stores/class'
import Icon from '@/components/Icon.vue'

const store = useClassStore()
const toastMsg = ref('')
function toast(msg: string) {
  toastMsg.value = msg
  setTimeout(() => (toastMsg.value = ''), 2400)
}

/* ---------- 名单（含生日，可单独改） ---------- */
const students = ref<any[]>([])
const todayMMDD = dayjs().format('MM-DD')

async function load() {
  if (!store.current) return
  try {
    const [detail, bd] = await Promise.all([
      get<{ students: any[] }>(`/api/classes/${store.current.id}`),
      get<{ names: string[] }>(`/api/classes/${store.current.id}/birthdays/today`).catch(() => ({ names: [] })),
    ])
    students.value = detail.students ?? []
    todayNames.value = bd.names ?? []
  } catch {
    students.value = []
  }
}
watch(() => store.current?.id, load, { immediate: true })
onMounted(() => { if (store.current) load() })

const todayNames = ref<string[]>([])
const named = computed(() => students.value.filter((s) => s.active))
const hasBirthday = computed(() => named.value.filter((s) => s.birthday))
const noBirthday = computed(() => named.value.filter((s) => !s.birthday))

/** 本月临近生日：当月内、今天之后（含今天，今天已在上区块显示则此处排除），按日期升序 */
const upcoming = computed(() => {
  const now = dayjs()
  const curMonth = now.format('MM')
  const today = now.date()
  return named.value
    .filter((s) => s.birthday)
    .map((s) => {
      const mm = String(s.birthday).slice(0, 2)
      const dd = Number(String(s.birthday).slice(3, 5))
      return { name: s.name, birthday: s.birthday, mm, dd }
    })
    .filter((x) => x.mm === curMonth && x.dd > today)
    .sort((a, b) => a.dd - b.dd)
    .map((x) => ({ ...x, days: x.dd - today }))
})

/* ---------- 单行修改生日 ---------- */
const editingId = ref<number | null>(null)
const editValue = ref('')
function startEdit(s: any) {
  editingId.value = s.id
  editValue.value = s.birthday ?? ''
}
async function saveEdit(s: any) {
  const v = editValue.value.trim()
  if (v && !/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v)) {
    toast('生日格式应为 MM-DD，如 03-08')
    return
  }
  try {
    // 复用服务端批量导入接口按姓名更新；空串需单独走清空（PUT students 暂不支持 birthday，用批量空值）
    await post(`/api/classes/${store.current!.id}/students/birthdays`, {
      birthdays: v ? [{ name: s.name, birthday: v }] : [],
    })
    // 空串 = 清空：批量接口会忽略空数组，这里直接本地刷新（服务端无清空接口，见下方说明）
    if (!v) {
      toast('清空生日请从名单中移除后重新导入；暂不支持单条清空')
    } else {
      toast(`${s.name} 生日已更新`)
    }
    editingId.value = null
    await load()
  } catch (e: any) {
    toast(e.message ?? '保存失败')
  }
}

/* ---------- Excel 导入：上传 → 预览 → 确认 ---------- */
const showImport = ref(false)
const importText = ref('')
const parsed = ref<Array<{ name: string; birthday: string }>>([])
const parseNote = ref('')
const fileInput = ref<HTMLInputElement | null>(null)
const importing = ref(false)
const result = ref<{ updated: number; missing: string[] } | null>(null)

function lineToBirthday(line: string): { name: string; birthday: string } | null {
  const t = line.trim()
  if (!t) return null
  const parts = t.split(/[\t,，\s]+/).map((x) => x.trim()).filter(Boolean)
  if (parts.length < 2) return null
  const name = parts[0]
  const raw = parts.slice(1).join(' ')
  if (!/^[\u4e00-\u9fa5a-zA-Z·]{2,6}$/.test(name)) return null
  let mmdd = ''
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(raw)
  if (m) mmdd = `${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`
  if (!mmdd) {
    m = /^(\d{1,2})[-/.](\d{1,2})$/.exec(raw)
    if (m) mmdd = `${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`
  }
  if (!mmdd) {
    m = /^(\d{1,2})月(\d{1,2})日?$/.exec(raw)
    if (m) mmdd = `${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`
  }
  if (!mmdd && /^\d{4,5}$/.test(raw)) {
    const d = new Date(Date.UTC(1899, 11, 30) + Number(raw) * 86400000)
    mmdd = `${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
  }
  if (!/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(mmdd)) return null
  return { name, birthday: mmdd }
}

function parseText() {
  const seen = new Set<string>()
  const list: Array<{ name: string; birthday: string }> = []
  let dropped = 0
  for (const line of importText.value.split(/\r?\n/)) {
    const item = lineToBirthday(line)
    if (!item || seen.has(item.name)) {
      if (line.trim()) dropped++
      continue
    }
    seen.add(item.name)
    list.push(item)
  }
  parsed.value = list
  parseNote.value = `识别到 ${list.length} 条${dropped ? ` · 忽略 ${dropped} 行（格式错误/重复）` : ''}`
}

async function onFile(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (!file) return
  parseNote.value = ''
  try {
    let text = ''
    if (/\.csv$|\.txt$/i.test(file.name)) {
      text = (await file.text()).replace(/^\uFEFF/, '')
    } else {
      const ExcelJS = await import('exceljs')
      const wb = new ExcelJS.Workbook()
      await wb.xlsx.load(await file.arrayBuffer())
      const ws = wb.worksheets[0]
      let nameCol = 0
      let bdayCol = 0
      ws.eachRow({ includeEmpty: false }, (row, rn) => {
        if (rn > 3) return
        row.eachCell({ includeEmpty: false }, (cell, col) => {
          const v = String(cell.value ?? '').trim()
          if (v.includes('姓名')) nameCol = col
          if (/生日|出生/.test(v)) bdayCol = col
        })
      })
      if (!nameCol || !bdayCol) {
        parseNote.value = '表格里没找到「姓名」和「生日」表头列'
        ;(e.target as HTMLInputElement).value = ''
        return
      }
      const lines: string[] = []
      ws.eachRow({ includeEmpty: false }, (row, rn) => {
        if (rn <= 3) return
        const n = String(row.getCell(nameCol).value ?? '').trim()
        const cv = row.getCell(bdayCol).value as any
        let b = ''
        if (cv instanceof Date) b = `${String(cv.getMonth() + 1).padStart(2, '0')}-${String(cv.getDate()).padStart(2, '0')}`
        else b = String(cv ?? '').trim()
        if (n && n !== '姓名' && b) lines.push(`${n}\t${b}`)
      })
      text = lines.join('\n')
    }
    importText.value = text
    parseText()
  } catch (err: any) {
    parseNote.value = '文件解析失败：' + (err.message ?? '未知错误')
  } finally {
    ;(e.target as HTMLInputElement).value = ''
  }
}

async function confirmImport() {
  if (!parsed.value.length) return
  importing.value = true
  try {
    const res = await post<{ updated: number; missing: string[] }>(
      `/api/classes/${store.current!.id}/students/birthdays`,
      { birthdays: parsed.value },
    )
    showImport.value = false
    result.value = { updated: res.updated, missing: res.missing }
    toast(`导入完成：更新 ${res.updated} 人${res.missing.length ? ` · 未匹配 ${res.missing.length} 人` : ''}`)
    await load()
  } catch (e: any) {
    toast(e.message ?? '导入失败')
  } finally {
    importing.value = false
  }
}
</script>

<template>
  <div>
    <!-- 当天寿星（大板同源：无则隐藏） -->
    <section v-if="todayNames.length" class="card pad today-card">
      <h3 class="sec-title"><Icon name="calendar" :size="15" /> 今天的寿星</h3>
      <div class="stars">
        <span v-for="n in todayNames" :key="n" class="star-chip">{{ n }}</span>
      </div>
      <p class="foot-note">这些数据已同步显示在大板右上角。</p>
    </section>

    <!-- 本月临近生日 -->
    <section v-if="upcoming.length" class="card pad upcoming-card">
      <h3 class="sec-title"><Icon name="calendar" :size="15" /> 本月临近生日</h3>
      <div class="upcoming-list">
        <div v-for="s in upcoming" :key="s.name" class="upcoming-row">
          <span class="up-name">{{ s.name }}</span>
          <span class="up-date num">{{ s.birthday }}</span>
          <span class="up-days">还有 {{ s.days }} 天</span>
        </div>
      </div>
    </section>

    <!-- 导入 -->
    <section class="card pad">
      <div class="row-between">
        <h3 class="sec-title">生日导入</h3>
        <button class="gbtn primary" @click="showImport = true; importText = ''; parsed = []; parseNote = ''; result = null">
          <Icon name="upload" :size="15" /> 导入 Excel
        </button>
      </div>
      <p class="foot-note">上传 Excel 自动识别「姓名」「生日」列；也可粘贴「姓名 生日」每行一条。只保存月日，不保存年份。</p>
      <p v-if="result" class="ok-text">上次导入：更新 {{ result.updated }} 人<template v-if="result.missing.length"> · 未匹配 {{ result.missing.join('、') }}</template></p>
    </section>

    <!-- 名单（逐人生日，可改） -->
    <section class="card pad">
      <h3 class="sec-title">学生生日（{{ hasBirthday.length }}/{{ named.length }} 已填）</h3>
      <div v-if="named.length" class="table-scroll">
        <table class="btable">
          <thead><tr><th>姓名</th><th>生日</th><th>操作</th></tr></thead>
          <tbody>
            <tr v-for="s in named" :key="s.id">
              <td class="tl">{{ s.name }}</td>
              <td>
                <template v-if="editingId === s.id">
                  <input v-model="editValue" class="ginput b-edit" maxlength="5" placeholder="MM-DD" />
                </template>
                <span v-else-if="s.birthday" class="num b-val">{{ s.birthday }}</span>
                <span v-else class="faint">未填</span>
              </td>
              <td>
                <button v-if="editingId === s.id" class="gmini" @click="saveEdit(s)">保存</button>
                <button v-else class="gmini" @click="startEdit(s)">修改</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="empty">暂无在册学生</p>
      <p v-if="noBirthday.length" class="foot-note">未填生日：{{ noBirthday.map((s) => s.name).join('、') }}</p>
    </section>

    <!-- 导入弹窗 -->
    <Teleport to="body">
      <div v-if="showImport" class="gbackdrop" @click.self="showImport = false">
        <div class="gpop" style="width: min(560px, 94vw)">
          <h3 class="sec-title">导入生日</h3>
          <p class="foot-note">支持 Excel 自动识别表头，兼容 2000-01-01 / 1月1日 / 01-01。</p>
          <input ref="fileInput" type="file" accept=".xlsx,.csv,.txt" class="ginput" style="width: 100%" @change="onFile" />
          <textarea
            v-model="importText"
            class="gtextarea"
            style="width: 100%; min-height: 140px; margin-top: 8px"
            placeholder="每行一位：姓名 生日&#10;张三 2000-01-15&#10;李四 3月8日"
            @input="parseText"
          ></textarea>
          <p v-if="parseNote" class="foot-note">{{ parseNote }}</p>
          <div v-if="parsed.length" class="preview">
            <span class="foot-note">预览（{{ parsed.length }} 条）：</span>
            <div class="chips">
              <span v-for="r in parsed" :key="r.name" class="chip">{{ r.name }} → {{ r.birthday }}</span>
            </div>
          </div>
          <div class="import-acts">
            <button class="gbtn" @click="showImport = false">取消</button>
            <button class="gbtn primary" :disabled="importing || !parsed.length" @click="confirmImport">
              确认导入 {{ parsed.length || '' }} 人
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <div v-if="toastMsg" class="gtoast">{{ toastMsg }}</div>
  </div>
</template>

<style scoped>
.today-card { border-color: var(--tile-hw); }
.today-card .sec-title { color: var(--tile-hw); }
.stars { display: flex; flex-wrap: wrap; gap: 8px; }
.star-chip { padding: 4px 12px; border-radius: 999px; background: var(--tile-hw-bg); color: var(--text); font-weight: 700; }
.upcoming-list { display: flex; flex-direction: column; }
.upcoming-row { display: flex; align-items: baseline; gap: 10px; padding: 7px 0; border-bottom: 1px solid var(--line-soft); }
.upcoming-row:last-child { border-bottom: none; }
.up-name { font-weight: 700; min-width: 72px; }
.up-date { color: var(--faint); font-size: 12px; }
.up-days { margin-left: auto; color: var(--tile-hw); font-weight: 700; font-size: 12.5px; }
.row-between { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.btable { width: 100%; border-collapse: collapse; font-size: 13px; }
.btable th { text-align: left; padding: 8px 6px; color: var(--muted); border-bottom: 1px solid var(--line); }
.btable td { padding: 8px 6px; border-bottom: 1px solid var(--line-soft); }
.btable .tl { font-weight: 600; }
.b-val { font-weight: 700; color: var(--primary); }
.faint { color: var(--faint); }
.b-edit { width: 96px; padding: 6px 8px; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.chip { padding: 3px 9px; border-radius: 999px; background: var(--field); font-size: 12px; }
.preview { margin-top: 10px; }
.import-acts { display: flex; justify-content: flex-end; gap: 8px; margin-top: 14px; }
</style>
