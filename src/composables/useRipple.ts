/**
 * iOS 风格点击涟漪：在点击元素内生成一圈扩散波纹。
 * 纯装饰、不拦截事件；动画结束自动移除节点。元素需 position:relative + overflow:hidden。
 */
export function spawnRipple(e: PointerEvent) {
  const node = e.currentTarget as HTMLElement | null
  if (!node) return
  const rect = node.getBoundingClientRect()
  const size = Math.max(rect.width, rect.height) * 2
  const ripple = document.createElement('span')
  ripple.className = 'ripple-wave'
  ripple.style.width = ripple.style.height = `${size}px`
  ripple.style.left = `${e.clientX - rect.left - size / 2}px`
  ripple.style.top = `${e.clientY - rect.top - size / 2}px`
  node.appendChild(ripple)
  ripple.addEventListener('animationend', () => ripple.remove(), { once: true })
}
