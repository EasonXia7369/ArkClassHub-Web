import { computed, reactive, watch } from 'vue'

/**
 * 个性化设置（本机浏览器存储，不影响服务端/其他设备）。
 * 写入 document.documentElement 的 CSS 变量，全站即时生效。
 */
const KEY = 'ark-personalization'

export type IconStyle = 'vivid' | 'soft'
export type ThemeColor = 'ink' | 'blue' | 'green' | 'coral'
export type HeroStyle = 'ink' | 'blue' | 'plain'
export type Density = 'comfortable' | 'compact'

export interface Personalization {
  iconStyle: IconStyle
  themeColor: ThemeColor
  heroStyle: HeroStyle
  density: Density
}

const DEFAULTS: Personalization = {
  iconStyle: 'vivid',
  themeColor: 'ink',
  heroStyle: 'ink',
  density: 'comfortable',
}

function read(): Personalization {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return { ...DEFAULTS }
    const p = JSON.parse(raw)
    return {
      iconStyle: ['vivid', 'soft'].includes(p.iconStyle) ? p.iconStyle : DEFAULTS.iconStyle,
      themeColor: ['ink', 'blue', 'green', 'coral'].includes(p.themeColor) ? p.themeColor : DEFAULTS.themeColor,
      heroStyle: ['ink', 'blue', 'plain'].includes(p.heroStyle) ? p.heroStyle : DEFAULTS.heroStyle,
      density: ['comfortable', 'compact'].includes(p.density) ? p.density : DEFAULTS.density,
    }
  } catch {
    return { ...DEFAULTS }
  }
}

/** 主题色对应的主色（浅色/深色由 CSS 变量自行适配，这里给浅色基准） */
const THEME_COLORS: Record<ThemeColor, { light: string; dark: string; soft: string }> = {
  ink: { light: '#181d26', dark: '#e8ebf0', soft: 'rgba(24,29,38,0.08)' },
  blue: { light: '#1b61c9', dark: '#6cb6ff', soft: 'rgba(27,97,201,0.1)' },
  green: { light: '#2f9e44', dark: '#63e68f', soft: 'rgba(47,158,68,0.1)' },
  coral: { light: '#d9480f', dark: '#ff9b7a', soft: 'rgba(217,72,15,0.1)' },
}

const HERO_GRADS: Record<HeroStyle, string> = {
  ink: 'linear-gradient(135deg, #181d26 0%, #243351 55%, #2f5bb8 100%)',
  blue: 'linear-gradient(135deg, #0a5cff 0%, #3a5be0 55%, #5e5ce6 100%)',
  plain: 'linear-gradient(135deg, #2f3542 0%, #3a4250 100%)',
}

/** 柔和风格：在 html 上加 data-icons=soft，由 CSS 提供各主题的柔和色 */
let initialized = false
const state = reactive<Personalization>(read())

function apply() {
  const root = document.documentElement
  const dark = root.classList.contains('dark') || localStorage.getItem('ark-theme') === 'dark'
  const c = THEME_COLORS[state.themeColor]
  root.style.setProperty('--primary', dark ? c.dark : c.light)
  root.style.setProperty('--primary-dark', dark ? c.light : c.dark)
  root.style.setProperty('--primary-soft', c.soft)
  root.style.setProperty('--on-primary', dark && state.themeColor === 'ink' ? '#181d26' : '#ffffff')
  root.style.setProperty('--hero-grad', HERO_GRADS[state.heroStyle])
  // 图标风格交给 CSS：浅/深主题各自有鲜明与柔和两套值
  root.dataset.icons = state.iconStyle
  root.dataset.density = state.density
}

export function usePersonalization() {
  if (!initialized) {
    initialized = true
    apply()
    watch(() => ({ ...state }), () => {
      localStorage.setItem(KEY, JSON.stringify({ ...state }))
      apply()
    }, { deep: true })
    // 深浅色切换时重新计算主色
    const mo = new MutationObserver(() => apply())
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
  }
  return { state, apply }
}
