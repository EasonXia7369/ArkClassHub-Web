/**
 * 全局操作反馈：点击涟漪（iOS 风格）。
 * 用事件委托在 document 上监听 pointerdown，一次覆盖所有按钮/链接/可点区。
 * 涟漪用 wrapper 裁剪到元素圆角内，不改动元素自身的 overflow（避免裁掉角标）。
 */

/** 可点元素选择器：按钮、链接、role=button 及卡片式可点区 */
const CLICKABLE = [
  'button',
  'a[href]',
  '[role="button"]',
  '.gmini',
  '.mini',
  '.nav',
  '.seg-btn',
  '.stu',
  '.cell',
  '.item-tab',
  '.miss-item',
  '.miss-stu',
  '.subject-card',
  '.parent-card',
  '.send-btn',
  '.menu-item',
  '.more-item',
].join(', ')

function isDisabled(el: HTMLElement): boolean {
  return (
    el.hasAttribute('disabled') ||
    el.getAttribute('aria-disabled') === 'true' ||
    (el as HTMLButtonElement).disabled === true
  )
}

/** 在元素内生成一圈涟漪（wrapper 负责圆角裁剪） */
export function spawnRipple(e: PointerEvent) {
  const node = (e.target as Element | null)?.closest?.(CLICKABLE) as HTMLElement | null
  if (!node || isDisabled(node)) return
  // 已有一个正在播放的涟漪就不再叠加
  if (node.querySelector(':scope > .ripple-wrap')) return
  // 静态定位的元素补 relative，保证 wrapper 以它为锚点
  if (getComputedStyle(node).position === 'static') node.style.position = 'relative'

  const rect = node.getBoundingClientRect()
  const size = Math.max(rect.width, rect.height) * 2
  const wrap = document.createElement('span')
  wrap.className = 'ripple-wrap'
  const ripple = document.createElement('span')
  ripple.className = 'ripple-wave'
  ripple.style.width = ripple.style.height = `${size}px`
  ripple.style.left = `${e.clientX - rect.left - size / 2}px`
  ripple.style.top = `${e.clientY - rect.top - size / 2}px`
  wrap.appendChild(ripple)
  node.appendChild(wrap)
  ripple.addEventListener('animationend', () => wrap.remove(), { once: true })
}

let installed = false
/** 在 App 根节点挂载后调用一次，全局生效；返回卸载函数 */
export function installGlobalRipple(): () => void {
  if (installed) return () => {}
  installed = true
  document.addEventListener('pointerdown', spawnRipple, true)
  return () => {
    document.removeEventListener('pointerdown', spawnRipple, true)
    installed = false
  }
}
