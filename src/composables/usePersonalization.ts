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
  /** 自定义背景图（压缩后的 dataURL），空串 = 使用默认渐变光斑 */
  bgImage: string
  /** 背景虚化程度 0–20px */
  bgBlur: number
  /** 暗化蒙版 0–80% */
  bgDim: number
}

const DEFAULTS: Personalization = {
  iconStyle: 'vivid',
  themeColor: 'ink',
  heroStyle: 'ink',
  density: 'comfortable',
  bgImage: '',
  bgBlur: 6,
  bgDim: 25,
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
      bgImage: typeof p.bgImage === 'string' ? p.bgImage : DEFAULTS.bgImage,
      bgBlur: Number.isFinite(p.bgBlur) ? Math.min(20, Math.max(0, p.bgBlur)) : DEFAULTS.bgBlur,
      bgDim: Number.isFinite(p.bgDim) ? Math.min(80, Math.max(0, p.bgDim)) : DEFAULTS.bgDim,
    }
  } catch {
    return { ...DEFAULTS }
  }
}

/**
 * 把图片文件压缩为适中的 JPEG dataURL：最长边 ≤1920px、质量 0.82，
 * 避免大图 dataURL 超过 localStorage 配额（通常 5MB）。
 */
export function imageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('读取图片失败'))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('图片解析失败'))
      img.onload = () => {
        const max = 1920
        const scale = Math.min(1, max / Math.max(img.width, img.height))
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(img.width * scale)
        canvas.height = Math.round(img.height * scale)
        const ctx = canvas.getContext('2d')
        if (!ctx) return reject(new Error('无法处理图片'))
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        resolve(canvas.toDataURL('image/jpeg', 0.82))
      }
      img.src = String(reader.result)
    }
    reader.readAsDataURL(file)
  })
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
  // 自定义背景：有图则隐藏默认光斑，由独立背景层显示
  root.style.setProperty('--bg-image', state.bgImage ? `url("${state.bgImage}")` : 'none')
  root.style.setProperty('--bg-blur', `${state.bgBlur}px`)
  root.style.setProperty('--bg-dim', String(state.bgDim / 100))
  root.dataset.bg = state.bgImage ? 'image' : 'default'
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
