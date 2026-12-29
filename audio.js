let sharedContext = null

function getContext() {
  if (typeof window === 'undefined') return null
  const AudioCtx = window.AudioContext || window.webkitAudioContext
  if (!AudioCtx) return null
  if (!sharedContext) {
    try {
      sharedContext = new AudioCtx()
    } catch {
      return null
    }
  }
  if (sharedContext.state === 'suspended') {
    sharedContext.resume().catch(() => {})
  }
  return sharedContext
}

function scheduleTone(ctx, { freq, start, duration, type = 'sine', volume = 0.07, slideTo = null }) {
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, start)
  if (slideTo !== null) {
    osc.frequency.exponentialRampToValueAtTime(slideTo, start + duration)
  }
  gain.gain.setValueAtTime(0.0001, start)
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.015)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration)
  osc.connect(gain).connect(ctx.destination)
  osc.start(start)
  osc.stop(start + duration + 0.02)
}

export function playSound(type, enabled) {
  if (!enabled) return
  const ctx = getContext()
  if (!ctx) return

  const now = ctx.currentTime
  switch (type) {
    case 'select':
      scheduleTone(ctx, { freq: 520, start: now, duration: 0.075, type: 'triangle', volume: 0.055, slideTo: 620 })
      break
    case 'play':
      scheduleTone(ctx, { freq: 210, start: now, duration: 0.1, type: 'sine', volume: 0.075, slideTo: 135 })
      break
    case 'shuffle':
      for (let i = 0; i < 6; i += 1) {
        scheduleTone(ctx, { freq: 260 + i * 38, start: now + i * 0.07, duration: 0.05, type: 'triangle', volume: 0.045 })
      }
      break
    case 'deal':
      for (let i = 0; i < 4; i += 1) {
        scheduleTone(ctx, { freq: 340 + i * 45, start: now + i * 0.06, duration: 0.055, type: 'triangle', volume: 0.05 })
      }
      break
    case 'capture':
      scheduleTone(ctx, { freq: 330, start: now, duration: 0.11, type: 'triangle', volume: 0.075 })
      scheduleTone(ctx, { freq: 494, start: now + 0.07, duration: 0.14, type: 'triangle', volume: 0.08 })
      break
    case 'basra':
      scheduleTone(ctx, { freq: 523.25, start: now, duration: 0.14, type: 'triangle', volume: 0.11 })
      scheduleTone(ctx, { freq: 659.25, start: now + 0.09, duration: 0.14, type: 'triangle', volume: 0.11 })
      scheduleTone(ctx, { freq: 783.99, start: now + 0.18, duration: 0.18, type: 'triangle', volume: 0.12 })
      scheduleTone(ctx, { freq: 1046.5, start: now + 0.27, duration: 0.34, type: 'sine', volume: 0.13 })
      break
    case 'error':
      scheduleTone(ctx, { freq: 190, start: now, duration: 0.12, type: 'sawtooth', volume: 0.045, slideTo: 140 })
      break
    case 'end':
      scheduleTone(ctx, { freq: 440, start: now, duration: 0.16, type: 'triangle', volume: 0.09 })
      scheduleTone(ctx, { freq: 392, start: now + 0.16, duration: 0.16, type: 'triangle', volume: 0.09 })
      scheduleTone(ctx, { freq: 523.25, start: now + 0.32, duration: 0.36, type: 'triangle', volume: 0.1 })
      break
    default:
      break
  }
}
