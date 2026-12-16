<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { get, del } from '@/api'

/** 全域日志管理（平台超管）：查看全部日志、逐条删除、一键清空（纯删除不留痕） */
const toastMsg = ref('')
function toast(msg: string) {
  toastMsg.value = msg
  setTimeout(() => (toastMsg.value = ''), 2200)
}
interface LogRow {
  id: number
  class_id: number | null
  class_name: string | null
  school_name: string | null
  ts: string
  actor: string
  actor_name: string | null
  action: string
  detail: string
}

const logs = ref<LogRow[]>([])
const loading = ref(false)
const confirmId = ref<number | null>(null)
const confirmClear = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined

async function load() {
  loading.value = true
  try {
    const res = await get<{ logs: LogRow[] }>('/api/admin/audit?limit=500')
    logs.value = res.logs
  } finally {
    loading.value = false
  }
}
onMounted(load)

/** 两段式确认：第一次点变红进入待确认态，3 秒内再点才真正删除 */
function askDelete(id: number) {
  if (confirmId.value === id) {
    doDelete(id)
    return
  }
  confirmId.value = id
  clearTimeout(timer)
  timer = setTimeout(() => (confirmId.value = null), 3000)
}

async function doDelete(id: number) {
  clearTimeout(timer)
  confirmId.value = null
  await del(`/api/admin/audit/${id}`)
  logs.value = logs.value.filter((l) => l.id !== id)
  toast('该条日志已删除')
}

async function clearAll() {
  if (!confirmClear.value) {
    confirmClear.value = true
    setTimeout(() => (confirmClear.value = false), 4000)
    return
  }
  confirmClear.value = false
  const res = await del<{ deleted: number }>('/api/admin/audit')
  logs.value = []
  toast(`已清空 ${res.deleted} 条日志`)
}
</script>

<template>
  <div class="audit-card">
    <div class="head">
      <div>
        <h3 class="set-title">全域日志</h3>
        <p class="set-desc">各校班级操作与平台全局操作记录（当前 {{ logs.length }} 条，最多加载最近 500 条）</p>
      </div>
      <div class="btns">
        <button class="mini" :disabled="loading" @click="load">{{ loading ? '刷新中…' : '刷新' }}</button>
        <button class="mini danger" :class="{ arming: confirmClear }" @click="clearAll">
          {{ confirmClear ? '再次点击确认清空' : '清空全部日志' }}
        </button>
      </div>
    </div>

    <div class="table-scroll">
      <table>
        <thead>
          <tr>
            <th style="width: 118px">时间</th>
            <th style="width: 84px">操作人</th>
            <th style="width: 110px">学校</th>
            <th style="width: 110px">班级</th>
            <th style="width: 130px">动作</th>
            <th>详情</th>
            <th style="width: 72px"></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="l in logs" :key="l.id">
            <td class="mono">{{ l.ts.slice(0, 16).replace('T', ' ') }}</td>
            <td class="nowrap">{{ l.actor_name ?? (l.actor === 'student' ? '学生' : l.actor) }}</td>
            <td class="nowrap">{{ l.school_name ?? '—' }}</td>
            <td class="nowrap">{{ l.class_name ?? '全局' }}</td>
            <td class="nowrap">{{ l.action }}</td>
            <td class="detail">{{ l.detail }}</td>
            <td>
              <button
                class="mini danger sm"
                :class="{ arming: confirmId === l.id }"
                :title="confirmId === l.id ? '再次点击确认删除' : '删除这条日志'"
                @click="askDelete(l.id)"
              >
                {{ confirmId === l.id ? '确认?' : '删除' }}
              </button>
            </td>
          </tr>
          <tr v-if="!logs.length && !loading">
            <td colspan="7" class="empty">暂无日志</td>
          </tr>
        </tbody>
      </table>
    </div>

    <p class="foot-note">删除立即生效、不可恢复且不留痕；「清空全部日志」会删除所有学校与全局日志，请谨慎操作。</p>
    <div v-if="toastMsg" class="gtoast">{{ toastMsg }}</div>
  </div>
</template>

<style scoped>
.audit-card {
  background: var(--panel);
  backdrop-filter: var(--glass-blur);
  -webkit-backdrop-filter: var(--glass-blur);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  box-shadow: var(--shadow), var(--glass-inset);
  padding: 14px 16px;
}
.head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}
.set-title {
  margin: 0 0 4px;
  font-size: 14px;
  font-weight: 600;
  color: var(--text);
}
.set-desc {
  margin: 0;
  font-size: 12px;
  color: var(--muted);
  line-height: 1.5;
}
.btns {
  display: flex;
  gap: 8px;
  flex: none;
}
.mini {
  padding: 7px 12px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--field);
  font-size: 12.5px;
  color: var(--muted);
  cursor: pointer;
  white-space: nowrap;
  font-family: inherit;
  transition: 0.12s;
}
.mini:hover {
  color: var(--text);
}
.mini.danger {
  color: var(--absent);
}
.mini.danger.arming {
  background: var(--absent-bg);
  border-color: var(--absent);
  color: var(--absent);
  font-weight: 700;
}
.mini.sm {
  padding: 4px 10px;
  border-radius: 8px;
  font-size: 12px;
}
.table-scroll {
  overflow-x: auto;
  border: 1px solid var(--line);
  border-radius: 10px;
}
table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12.5px;
}
th {
  position: sticky;
  top: 0;
  background: var(--field);
  color: var(--muted);
  font-size: 12px;
  padding: 8px 10px;
  border-bottom: 1px solid var(--line);
  text-align: left;
  z-index: 1;
}
td {
  padding: 6px 10px;
  border-bottom: 1px solid var(--line-soft);
  color: var(--text);
  vertical-align: top;
}
td.mono {
  font-variant-numeric: tabular-nums;
  color: var(--muted);
  white-space: nowrap;
}
td.nowrap,
th {
  white-space: nowrap;
}
td.detail {
  color: var(--muted);
  word-break: break-all;
  min-width: 140px;
}
td.empty {
  text-align: center;
  color: var(--faint);
  padding: 24px 0;
}
.foot-note {
  color: var(--faint);
  font-size: 12px;
  margin: 10px 2px 0;
}
</style>
