<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { RouterView, useRoute } from 'vue-router'
import AppShell from '@/components/AppShell.vue'
import UpdateNotice from '@/components/UpdateNotice.vue'
import SelectionContextMenu from '@/components/SelectionContextMenu.vue'
import { useUpdateNotice } from '@/composables/useUpdateNotice'
import { installGlobalRipple } from '@/composables/useRipple'
import { usePersonalization } from '@/composables/usePersonalization'

const route = useRoute()
const isShell = computed(() => !route.meta.public)

const { check } = useUpdateNotice()
const { apply: applyPersonalization } = usePersonalization()
applyPersonalization()
let uninstallRipple: (() => void) | null = null
onMounted(() => {
  check()
  uninstallRipple = installGlobalRipple()
})
onBeforeUnmount(() => uninstallRipple?.())
</script>

<template>
  <!-- 个性化背景层：独立层做虚化与暗化，内容不受影响 -->
  <div class="ark-bg" aria-hidden="true"><div class="ark-bg-img"></div></div>
  <AppShell v-if="isShell">
    <RouterView />
    <UpdateNotice />
  </AppShell>
  <RouterView v-else />
  <!-- 选中文字右键菜单（全选/复制，浏览器端；桌面壳用原生菜单，此处自动跳过） -->
  <SelectionContextMenu />
</template>
