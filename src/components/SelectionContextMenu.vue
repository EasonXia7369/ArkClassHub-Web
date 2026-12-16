<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { isDesktop } from '@/utils/platform'

/**
 * 选中文字右键菜单（Web/PWA 浏览器端）：全选 + 复制。
 * 桌面壳内不启用（壳有自己的原生右键菜单）；触屏与输入框/可编辑区域也不接管，
 * 交给浏览器原生菜单。未选中文字时不拦截，保持浏览器默认行为。
 */
const visible = ref(false)
const x = ref(0)
const y = ref(0)
const text = ref('')

function close() {
  visible.value = false
}

function onContextMenu(e: MouseEvent) {
  if (isDesktop) return
  if (!window.matchMedia?.('(pointer: fine)').matches) return
  const t = e.target as HTMLElement | null
  if (t?.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return
  const sel = window.getSelection()
  const hit = sel?.toString().trim() ?? ''
  if (!hit) return
  e.preventDefault()
  text.value = sel!.toString()
  const mw = 132
  const mh = 84
  x.value = Math.max(4, Math.min(e.clientX, window.innerWidth - mw - 8))
  y.value = Math.max(4, Math.min(e.clientY, window.innerHeight - mh - 8))
  visible.value = true
}

async function copySel() {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text.value)
    } else {
      const ta = document.createElement('textarea')
      ta.value = text.value
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      ta.remove()
    }
  } catch {
    /* 剪贴板不可用时静默（非安全上下文等） */
  }
  close()
}

function selectAll() {
  const sel = window.getSelection()
  if (sel && document.body) sel.selectAllChildren(document.body)
  close()
}

function onDocMousedown(e: MouseEvent) {
  if (!visible.value) return
  const t = e.target as HTMLElement | null
  if (t?.closest('.sel-menu')) return
  close()
}

function onKeydown(e: KeyboardEvent) {
  if (visible.value && e.key === 'Escape') close()
}

onMounted(() => {
  window.addEventListener('contextmenu', onContextMenu, true)
  window.addEventListener('mousedown', onDocMousedown, true)
  window.addEventListener('keydown', onKeydown, true)
})
onBeforeUnmount(() => {
  window.removeEventListener('contextmenu', onContextMenu, true)
  window.removeEventListener('mousedown', onDocMousedown, true)
  window.removeEventListener('keydown', onKeydown, true)
})
</script>

<template>
  <Teleport to="body">
    <div v-if="visible" class="sel-menu" :style="{ left: x + 'px', top: y + 'px' }">
      <button class="sel-item" @click="selectAll">全选</button>
      <button class="sel-item" @click="copySel">复制</button>
    </div>
  </Teleport>
</template>

<style scoped>
.sel-menu {
  position: fixed;
  z-index: 300;
  min-width: 120px;
  background: var(--panel-strong);
  backdrop-filter: var(--glass-blur);
  -webkit-backdrop-filter: var(--glass-blur);
  border: 1px solid var(--line);
  border-radius: 10px;
  box-shadow: 0 8px 24px -8px rgba(16, 24, 40, 0.35);
  padding: 4px;
  display: flex;
  flex-direction: column;
}
.sel-item {
  border: none;
  background: none;
  text-align: left;
  font-size: 13px;
  color: var(--text);
  padding: 8px 12px;
  border-radius: 8px;
  cursor: pointer;
  font-family: inherit;
  transition: background 0.12s;
}
.sel-item:hover {
  background: var(--field-hover);
}
</style>
