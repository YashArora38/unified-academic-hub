import { useEffect } from 'react'

function draw3DIsometricEmblem(ctx, size, angle) {
  ctx.clearRect(0, 0, size, size)
  const cx = size / 2
  const cy = size / 2
  const spinScale = Math.max(0.22, Math.abs(Math.cos(angle)))
  const shimmer = 0.5 + 0.5 * Math.sin(angle * 2)

  ctx.save()
  ctx.translate(cx, cy)
  ctx.scale(spinScale, 1)
  ctx.translate(-cx, -cy)

  // Outer shield/cube silhouette
  const topGrad = ctx.createLinearGradient(10, 6, 54, 28)
  topGrad.addColorStop(0, '#67E8F9')
  topGrad.addColorStop(1, '#3B82F6')

  const leftGrad = ctx.createLinearGradient(10, 18, 32, 58)
  leftGrad.addColorStop(0, '#3B82F6')
  leftGrad.addColorStop(1, '#1D4ED8')

  const rightGrad = ctx.createLinearGradient(32, 28, 54, 54)
  rightGrad.addColorStop(0, '#2563EB')
  rightGrad.addColorStop(1, '#1E40AF')

  // Top face
  ctx.beginPath()
  ctx.moveTo(32, 6)
  ctx.lineTo(54, 17.5)
  ctx.lineTo(32, 29)
  ctx.lineTo(10, 17.5)
  ctx.closePath()
  ctx.fillStyle = topGrad
  ctx.fill()

  // Left face
  ctx.beginPath()
  ctx.moveTo(10, 17.5)
  ctx.lineTo(32, 29)
  ctx.lineTo(32, 59)
  ctx.quadraticCurveTo(14, 52, 10, 36)
  ctx.closePath()
  ctx.fillStyle = leftGrad
  ctx.fill()

  // Right face
  ctx.beginPath()
  ctx.moveTo(54, 17.5)
  ctx.lineTo(32, 29)
  ctx.lineTo(32, 59)
  ctx.quadraticCurveTo(50, 52, 54, 36)
  ctx.closePath()
  ctx.fillStyle = rightGrad
  ctx.fill()

  // Cyan bevel highlight
  ctx.strokeStyle = `rgba(186, 230, 253, ${0.55 + shimmer * 0.45})`
  ctx.lineWidth = 2.2
  ctx.beginPath()
  ctx.moveTo(10, 17.5)
  ctx.lineTo(32, 29)
  ctx.lineTo(54, 17.5)
  ctx.stroke()

  // White academic diamond center
  ctx.beginPath()
  ctx.moveTo(32, 13.5)
  ctx.lineTo(42, 18.6)
  ctx.lineTo(32, 23.7)
  ctx.lineTo(22, 18.6)
  ctx.closePath()
  ctx.fillStyle = 'rgba(255,255,255,0.95)'
  ctx.fill()

  ctx.restore()
}

/**
 * Dynamically spins a crisp 3D-perspective favicon on an offscreen canvas while
 * the dashboard prepares or AI synthesizes content, then restores /favicon.svg when idle.
 */
export function useAnimatedFavicon(isAnimating) {
  useEffect(() => {
    const link =
      document.querySelector("link[rel~='icon']") ||
      (() => {
        const el = document.createElement('link')
        el.rel = 'icon'
        document.head.appendChild(el)
        return el
      })()

    if (!isAnimating) {
      link.type = 'image/svg+xml'
      link.href = '/favicon.svg'
      return undefined
    }

    const canvas = document.createElement('canvas')
    canvas.width = 64
    canvas.height = 64
    const ctx = canvas.getContext('2d')
    if (!ctx) return undefined

    let angle = 0
    const interval = window.setInterval(() => {
      angle += 0.24
      draw3DIsometricEmblem(ctx, 64, angle)
      link.type = 'image/png'
      link.href = canvas.toDataURL('image/png')
    }, 85)

    return () => {
      window.clearInterval(interval)
      link.type = 'image/svg+xml'
      link.href = '/favicon.svg'
    }
  }, [isAnimating])
}
