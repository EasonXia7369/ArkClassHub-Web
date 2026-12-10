<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { RouterView, useRoute } from 'vue-router'
import AppShell from '@/components/AppShell.vue'
import UpdateNotice from '@/components/UpdateNotice.vue'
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
  <AppShell v-if="isShell">
    <RouterView />
    <UpdateNotice />
  </AppShell>
  <RouterView v-else />
</template>
