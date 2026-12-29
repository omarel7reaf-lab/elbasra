function wait(ms, signal) {
  return new Promise((resolve) => {
    if (signal?.aborted || ms <= 0) {
      resolve(false)
      return
    }
    const id = setTimeout(() => {
      cleanup()
      resolve(true)
    }, ms)
    function onAbort() {
      clearTimeout(id)
      cleanup()
      resolve(false)
    }
    function cleanup() {
      if (signal) signal.removeEventListener('abort', onAbort)
    }
    if (signal) signal.addEventListener('abort', onAbort, { once: true })
  })
}

function createCardClone(sourceRect, html, extraClass = '') {
  const node = document.createElement('div')
  node.className = `flying-card-wrapper ${extraClass}`
  node.style.left = `${sourceRect.left}px`
  node.style.top = `${sourceRect.top}px`
  node.style.width = `${sourceRect.width}px`
  node.style.height = `${sourceRect.height}px`
  node.innerHTML = html
  return node
}

function rectCenter(rect) {
  return {
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
  }
}

export function clearFxLayer(layer) {
  if (layer) layer.innerHTML = ''
}

/**
 * Flies a card smoothly from `fromRect` to `toRect` over `durationMs` (default 250ms).
 */
export async function flyCardToRect({
  fxLayer,
  fromRect,
  toRect,
  cardHtml,
  durationMs = 250,
  extraClass = '',
  keepNode = false,
  signal,
}) {
  if (!fxLayer || !fromRect || !toRect || signal?.aborted) return null

  const clone = createCardClone(fromRect, cardHtml, extraClass)
  fxLayer.appendChild(clone)

  const fromC = rectCenter(fromRect)
  const toC = rectCenter(toRect)
  const dx = toC.x - fromC.x
  const dy = toC.y - fromC.y
  const scaleX = toRect.width / Math.max(fromRect.width, 1)
  const scaleY = toRect.height / Math.max(fromRect.height, 1)
  const scale = Math.min(scaleX, scaleY, 1.15)

  const anim = clone.animate(
    [
      { transform: 'translate(0px, 0px) scale(1)', opacity: 1 },
      { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: 1 },
    ],
    {
      duration: durationMs,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      fill: 'forwards',
    }
  )

  const ok = await wait(durationMs, signal)
  if (!ok || !keepNode) {
    anim.cancel()
    clone.remove()
    return null
  }
  return clone
}

/**
 * Animates captured table cards gathering onto the played card center, then flying
 * together as one neat stack into the winner's captured pile.
 */
export async function animateGatherToPile({
  fxLayer,
  playedCenterRect,
  capturedEntries,
  playedCardHtml,
  pileRect,
  owner,
  signal,
}) {
  if (!fxLayer || !playedCenterRect || !pileRect || signal?.aborted) return

  // Create flying clones for each captured card + played card
  const bundleNodes = []
  for (const entry of capturedEntries) {
    const node = createCardClone(entry.rect, entry.html, 'is-gathering')
    fxLayer.appendChild(node)
    bundleNodes.push({ node, startRect: entry.rect })
  }
  const playedNode = createCardClone(playedCenterRect, playedCardHtml, 'is-played-focus')
  fxLayer.appendChild(playedNode)
  bundleNodes.push({ node: playedNode, startRect: playedCenterRect })

  // Step 1: gather captured cards onto the played card center (240ms)
  const targetC = rectCenter(playedCenterRect)
  bundleNodes.forEach(({ node, startRect }, idx) => {
    const c = rectCenter(startRect)
    const dx = targetC.x - c.x
    const dy = targetC.y - c.y
    const rot = (idx - bundleNodes.length / 2) * 3
    node.animate(
      [
        { transform: 'translate(0px, 0px) scale(1) rotate(0deg)', opacity: 1 },
        { transform: `translate(${dx}px, ${dy}px) scale(0.96) rotate(${rot}deg)`, opacity: 1 },
      ],
      {
        duration: 240,
        easing: 'cubic-bezier(0.25, 0.85, 0.35, 1)',
        fill: 'forwards',
      }
    )
  })

  if (!(await wait(260, signal))) {
    bundleNodes.forEach(({ node }) => node.remove())
    return
  }

  // Step 2: move entire stacked group into the receiving pile (340ms)
  const pileC = rectCenter(pileRect)
  bundleNodes.forEach(({ node, startRect }, idx) => {
    const c = rectCenter(startRect)
    const gatherDx = targetC.x - c.x
    const gatherDy = targetC.y - c.y
    const pileDx = pileC.x - c.x
    const pileDy = pileC.y - c.y
    const spread = owner === 'player' ? -idx : idx
    node.animate(
      [
        { transform: `translate(${gatherDx}px, ${gatherDy}px) scale(0.96)`, opacity: 1 },
        { transform: `translate(${pileDx + spread}px, ${pileDy}px) scale(0.46)`, opacity: 0.15 },
      ],
      {
        duration: 340,
        easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
        fill: 'forwards',
      }
    )
  })

  await wait(350, signal)
  bundleNodes.forEach(({ node }) => node.remove())
}

/**
 * Triggers a lightweight CSS particle + BASRA badge burst on the table zone.
 */
export function spawnBasraBurst(hostElement) {
  if (!hostElement) return
  const existing = hostElement.querySelector('.basra-burst')
  if (existing) existing.remove()

  const burst = document.createElement('div')
  burst.className = 'basra-burst'
  burst.setAttribute('aria-hidden', 'true')

  const particles = Array.from({ length: 18 }, (_, i) => {
    const angle = (i / 18) * 360
    const dist = 78 + (i % 3) * 28
    const size = 6 + (i % 3) * 3
    return `<span class="basra-particle" style="--angle:${angle}deg;--dist:${dist}px;--size:${size}px"></span>`
  }).join('')

  burst.innerHTML = `
    <div class="basra-ring"></div>
    ${particles}
    <div class="basra-badge">
      <strong>BASRA</strong>
      <small>+10 نقاط</small>
    </div>
  `
  hostElement.appendChild(burst)

  setTimeout(() => {
    burst.remove()
  }, 1150)
}
