<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import Icon from '@/components/Icon.vue'
import { useUpdateNotice } from '@/composables/useUpdateNotice'

const { visible, changes, version, buildAt, close, allChanges } = useUpdateNotice()
const router = useRouter()

/** Esc 关闭弹窗（与 AppShell 弹层栈保持一致） */
onMounted(() => {
  window.addEventListener('keydown', onKeydown)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
})
function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') close()
}

/** 条目按标签着色 */
const tagClass = computed(() => {
  return (tag: string) => {
    switch (tag) {
      case '新增': return 'tag-add'
      case '修复': return 'tag-fix'
      case '优化': return 'tag-opt'
      case '更改': return 'tag-chg'
      case '安全': return 'tag-sec'
      case '发布': return 'tag-rel'
      default: return 'tag-add'
    }
  }
})

const tagLabel = (tag: string) => ({ '新增': '新功能', '修复': '修复', '优化': '优化', '更改': '调整', '安全': '安全', '发布': '发布' }[tag] ?? tag)

function goAbout() {
  close()
  void router.push('/about')
}
</script>

<template>
  <div v-if="visible" class="gbackdrop" @click.self="close">
    <div class="gpop update-notice">
      <h2 class="title">已更新至 v{{ version }}</h2>
      <div class="meta">{{ buildAt }}</div>

      <div class="changelog">
        <div v-for="g in changes" :key="g.date" class="entry">
          <div class="head">
            <span class="date">{{ g.date }}</span>
            <span class="ver">v{{ g.version }}</span>
          </div>
          <div class="items">
            <div
              v-for="it in g.items"
              :key="it.text"
              class="item"
            >
              <span class="tag" :class="tagClass(it.tag)">{{ tagLabel(it.tag) }}</span>
              <span class="text">{{ it.text }}</span>
            </div>
          </div>
        </div>
      </div>

      <div class="actions">
        <button class="gbtn" @click="close">知道了</button>
        <button class="gbtn primary" @click="goAbout">查看完整更新记录</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.update-notice {
  width: min(520px, 92vw);
  max-height: 80vh;
  overflow: auto;
}
.title {
  margin: 0 0 6px;
  font-size: 17px;
  font-weight: 700;
  color: var(--text);
}
.meta {
  margin: 0 0 14px;
  font-size: 12px;
  color: var(--faint);
}
.changelog {
  margin: 0;
}
.entry {
  margin: 0 0 14px;
}
.entry .head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 6px;
}
.entry .date {
  font-size: 13px;
  color: var(--faint);
}
.entry .ver {
  font-size: 12px;
  color: var(--muted);
  font-weight: 600;
}
.entry .items {
  margin: 0;
  padding-left: 14px;
}
.item {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 0 0 6px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--text);
}
.tag {
  flex: none;
  font-size: 11px;
  font-weight: 700;
  padding: 1px 7px;
  border-radius: 999px;
  letter-spacing: 0.04em;
}
.tag-add { background: #e7f3ff; color: #0a84ff; }
.tag-fix { background: #fdecec; color: #ff453a; }
.tag-opt { background: #effaf0; color: #30d158; }
.tag-chg { background: #fdf3e3; color: #ff9f0a; }
.tag-sec { background: #f4eaf9; color: #bf5af2; }
.tag-rel { background: #eef3ff; color: #64a2ff; }
.actions {
  display: flex;
  gap: 8px;
  margin-top: 14px;
  justify-content: flex-end;
}
.actions .gbtn.primary {
  background: var(--primary);
  border-color: var(--primary);
  color: #fff;
}
</style>
