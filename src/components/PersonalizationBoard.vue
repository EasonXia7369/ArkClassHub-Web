<script setup lang="ts">
import { ref } from 'vue'
import { usePersonalization, imageToDataUrl } from '@/composables/usePersonalization'

/** 个性化：仅本设备生效（localStorage），从班级设置独立出来成为顶层 tab */
const { state: personal } = usePersonalization()
const bgFile = ref<HTMLInputElement | null>(null)
const toastMsg = ref('')

function toast(msg: string) {
  toastMsg.value = msg
  setTimeout(() => (toastMsg.value = ''), 2600)
}

async function onBgPick(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (!file) return
  try {
    personal.bgImage = await imageToDataUrl(file)
    toast('背景图片已应用')
  } catch (err: any) {
    toast(err?.message ?? '图片处理失败')
  }
  if (bgFile.value) bgFile.value.value = ''
}

function clearBg() {
  personal.bgImage = ''
  toast('已恢复默认背景')
}
</script>

<template>
  <div class="glass pad">
    <div class="p-head">
      <h3 class="sec-title">个性化</h3>
      <span class="local-badge">仅本设备生效</span>
    </div>
    <p class="foot-note" style="margin: 0 0 12px">
      这些设置只保存在本机浏览器，换设备不生效、也不影响其他老师；修改后全站立即更新。
    </p>

    <div class="personal-grid">
      <label class="personal-item">
        <span>图标风格</span>
        <div class="gseg">
          <button :class="{ on: personal.iconStyle === 'vivid' }" @click="personal.iconStyle = 'vivid'">鲜明</button>
          <button :class="{ on: personal.iconStyle === 'soft' }" @click="personal.iconStyle = 'soft'">柔和</button>
        </div>
      </label>
      <label class="personal-item">
        <span>主题色</span>
        <div class="gseg">
          <button :class="{ on: personal.themeColor === 'ink' }" @click="personal.themeColor = 'ink'">墨黑</button>
          <button :class="{ on: personal.themeColor === 'blue' }" @click="personal.themeColor = 'blue'">蓝</button>
          <button :class="{ on: personal.themeColor === 'green' }" @click="personal.themeColor = 'green'">绿</button>
          <button :class="{ on: personal.themeColor === 'coral' }" @click="personal.themeColor = 'coral'">珊瑚</button>
        </div>
      </label>
      <label class="personal-item">
        <span>时钟卡样式</span>
        <div class="gseg">
          <button :class="{ on: personal.heroStyle === 'ink' }" @click="personal.heroStyle = 'ink'">深墨</button>
          <button :class="{ on: personal.heroStyle === 'blue' }" @click="personal.heroStyle = 'blue'">蓝紫</button>
          <button :class="{ on: personal.heroStyle === 'plain' }" @click="personal.heroStyle = 'plain'">素色</button>
        </div>
      </label>
      <label class="personal-item">
        <span>界面密度</span>
        <div class="gseg">
          <button :class="{ on: personal.density === 'comfortable' }" @click="personal.density = 'comfortable'">标准</button>
          <button :class="{ on: personal.density === 'compact' }" @click="personal.density = 'compact'">紧凑</button>
        </div>
      </label>
    </div>

    <div class="bg-setting">
      <span class="bg-label">背景图片（上传后本机保存，自动压缩）</span>
      <div class="row" style="align-items: center">
        <input ref="bgFile" type="file" accept="image/*" class="ginput" style="flex: 1" @change="onBgPick" />
        <button v-if="personal.bgImage" class="gmini danger" @click="clearBg">恢复默认</button>
      </div>
      <div v-if="personal.bgImage" class="bg-preview" :style="{ backgroundImage: `url(${personal.bgImage})` }"></div>
      <label class="bg-slider">
        <span>虚化程度 {{ personal.bgBlur }}px</span>
        <input v-model.number="personal.bgBlur" type="range" min="0" max="20" step="1" />
      </label>
      <label class="bg-slider">
        <span>暗化蒙版 {{ personal.bgDim }}%</span>
        <input v-model.number="personal.bgDim" type="range" min="0" max="80" step="5" />
      </label>
    </div>

    <div v-if="toastMsg" class="gtoast">{{ toastMsg }}</div>
  </div>
</template>

<style scoped>
.p-head {
  display: flex;
  align-items: center;
  gap: 10px;
}
.local-badge {
  font-size: 11.5px;
  padding: 2px 10px;
  border-radius: 999px;
  background: var(--primary-soft);
  color: var(--primary);
  font-weight: 600;
}
.bg-setting {
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px dashed var(--line);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.bg-label {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--muted);
}
.bg-preview {
  height: 90px;
  border-radius: 10px;
  background-size: cover;
  background-position: center;
  border: 1px solid var(--line);
}
.bg-slider {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12.5px;
  color: var(--text);
}
.bg-slider span {
  flex: none;
  width: 110px;
}
.bg-slider input[type='range'] {
  flex: 1;
  accent-color: var(--primary);
}
.personal-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 12px 18px;
}
.personal-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.personal-item > span {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--muted);
}
.personal-item .gseg {
  align-self: flex-start;
}
</style>
