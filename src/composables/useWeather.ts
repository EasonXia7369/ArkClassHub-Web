/** 天气展示模型（与 Server /api/classes/:id/weather 返回一致） */
export interface Weather {
  city: string
  temp: number
  code: number
  /** 内置小米源提供的精确天气描述；自定义 Open-Meteo 源则按 code 推导 */
  label?: string
  high: number
  low: number
  precipitation: number
  windSpeed: number
  windDir: number
  observedAt: string
}

/** 气象预警（中央气象台或自定义接口），按级别配色 */
export interface Alarm {
  title: string
  text: string
  level: 'blue' | 'yellow' | 'orange' | 'red'
  issuedAt: string
  url: string
  /** 预警正文，鼠标悬停时显示 */
  detail?: string
}

/** WMO 天气码 → 中文描述 + 图标语义名 */
export function weatherOf(code: number): { label: string; icon: string } {
  if (code === 0) return { label: '晴', icon: 'weatherSun' }
  if (code === 1) return { label: '大部晴朗', icon: 'weatherSun' }
  if (code === 2) return { label: '局部多云', icon: 'weatherCloudSun' }
  if (code === 3) return { label: '阴', icon: 'weatherCloud' }
  if (code === 45 || code === 48) return { label: '雾', icon: 'weatherFog' }
  if (code >= 51 && code <= 57) return { label: '毛毛雨', icon: 'weatherDrizzle' }
  if (code >= 61 && code <= 65) return { label: '雨', icon: 'weatherRain' }
  if (code === 66 || code === 67) return { label: '冻雨', icon: 'weatherRain' }
  if (code >= 71 && code <= 77) return { label: '雪', icon: 'weatherSnow' }
  if (code >= 80 && code <= 82) return { label: '阵雨', icon: 'weatherRain' }
  if (code === 85 || code === 86) return { label: '阵雪', icon: 'weatherSnow' }
  if (code >= 95) return { label: '雷暴', icon: 'weatherThunder' }
  return { label: '未知', icon: 'weatherCloud' }
}

/** 风向角度 → 中文方位（八方位） */
export function windDirOf(deg: number): string {
  const dirs = ['北', '东北', '东', '东南', '南', '西南', '西', '西北']
  return dirs[Math.round(deg / 45) % 8]
}

/** 风级（蒲福风级近似，按 km/h） */
export function windLevelOf(kmh: number): number {
  const thresholds = [1, 5, 11, 19, 28, 38, 49, 61, 74, 88, 102, 118]
  let level = 0
  for (const t of thresholds) if (kmh >= t) level++
  return level
}
