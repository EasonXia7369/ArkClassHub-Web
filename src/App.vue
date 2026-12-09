<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { RouterView, useRoute } from 'vue-router'
import AppShell from '@/components/AppShell.vue'
import UpdateNotice from '@/components/UpdateNotice.vue'
import { useUpdateNotice } from '@/composables/useUpdateNotice'

const route = useRoute()
const isShell = computed(() => !route.meta.public)

const { check } = useUpdateNotice()
onMounted(() => {
  check()
})
</script>

<template>
  <AppShell v-if="isShell">
    <RouterView />
    <UpdateNotice />
  </AppShell>
  <RouterView v-else />
</template>
