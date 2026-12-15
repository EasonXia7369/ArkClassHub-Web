import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { isDesktop } from '@/utils/platform'
import { APP_VERSION, BUILD_AT, CHANGELOG, type ChangeEntry } from '@/generated/version'
import { beijingTime } from '@/utils/dates'

const SEEN_KEY = 'ark-last-version'

/** 本次更新涉及的日期分组（上次版本之后的新条目） */
function pickNewChanges(prevVersion: string | null): ChangeEntry[] {
  if (!prevVersion) return []
  // 版本号按日常位递增，遇到前三位进位也视为新版本
  const rank = (v: string) => {
    const p = v.split('.').map(Number)
    return ((p[0] || 0) * 1000 + (p[1] || 0)) * 1000 + (p[2] || 0) * 10000 + (p[3] || 0)
  }
  const prev = rank(prevVersion)
  return CHANGELOG.filter((e) => rank(e.version) > prev)
}

/**
 * 更新提示：教师/管理员端在检测到前端版本变化时弹窗展示本次 CHANGELOG。
 * 家长端、一体机（kiosk）不弹；首次访问只记录版本不弹。
 */
export function useUpdateNotice() {
  const route = useRoute()
  const auth = useAuthStore()
  const visible = ref(false)
  const changes = ref<ChangeEntry[]>([])
  const version = APP_VERSION
  const buildAt = beijingTime(BUILD_AT)

  const allowed = computed(() => {
    if (isDesktop === undefined ? false : isDesktop) {
      // 桌面端同样只对教师/管理员生效，家长/一体机门不弹
    }
    const path = route.path
    if (path.startsWith('/parent') || path === '/kiosk') return false
    const role = auth.user?.role
    return role === 'teacher' || role === 'admin'
  })

  function check() {
    if (!allowed.value) return
    const prev = localStorage.getItem(SEEN_KEY)
    localStorage.setItem(SEEN_KEY, APP_VERSION)
    if (prev && prev !== APP_VERSION) {
      changes.value = pickNewChanges(prev)
      visible.value = true
    }
  }

  function close() {
    visible.value = false
    changes.value = []
  }

  return { visible, changes, version, buildAt, check, close, allChanges: CHANGELOG }
}
