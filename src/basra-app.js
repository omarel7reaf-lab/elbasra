import './basra.css'
import {
  MATCH_DURATION_SECONDS,
  chooseAiCard,
  createDeck,
  createInitialState,
  dealNextHands,
  finalizeMatch,
  findCapturePlan,
  formatClock,
  getScoreBreakdown,
  hasAnyLegalPlay,
  isDiamondSeven,
  isJack,
  isLegalPlay,
  isRedSuit,
  playCard,
  shuffleDeck,
  verifyDeckIntegrity,
} from './game.js'
import { playSound } from './audio.js'
import {
  animateGatherToPile,
  clearFxLayer,
  flyCardToRect,
  spawnBasraBurst,
} from './animations.js'

const app = document.querySelector('#app')

const settings = {
  sound: localStorage.getItem('basra_sound') !== 'false',
  animation: localStorage.getItem('basra_animation') !== 'false',
}

let state = createInitialState()
state.phase = 'start'

let selectedCardId = null
let isAnimating = false
let matchEndTime = 0
let remainingMs = MATCH_DURATION_SECONDS * 1000
let timerStatus = 'idle' // 'idle' | 'running' | 'paused'
let secondsLeft = MATCH_DURATION_SECONDS
let timerId = null
let aiId = null
let shuffleTimerId = null
let matchAbort = null
let dom = null

function waitMs(ms, signal) {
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

function cardLabel(card) {
  if (!card) return 'كارت'
  if (isJack(card)) return `الولد ${card.suit}`
  if (isDiamondSeven(card)) return 'سبعة الديناري 7♦'
  return `${card.rank} ${card.suit}`
}

function cardMarkup(card, { back = false, playable = false, selected = false, table = false, preview = false, captureTarget = false, illegal = false } = {}) {
  if (back) {
    return '<div class="card card-back" aria-label="كارت الخصم"></div>'
  }
  if (!card) return ''

  const classes = [
    'card',
    isRedSuit(card.suit) ? 'is-red' : '',
    isJack(card) ? 'is-jack' : '',
    isDiamondSeven(card) ? 'is-diamond-seven' : '',
    table ? 'table-card' : '',
    selected ? 'is-selected' : '',
    preview ? 'is-preview-target' : '',
    captureTarget ? 'is-capture-target' : '',
    illegal ? 'is-illegal' : '',
  ]
    .filter(Boolean)
    .join(' ')

  const badge = isDiamondSeven(card)
    ? '<em class="card-tag is-gold">7♦</em>'
    : isJack(card)
      ? '<em class="card-tag is-blue">ولد</em>'
      : ''

  const inner = `
    <span class="card-rank">${card.rank}</span>
    <span class="card-suit">${card.suit}</span>
    <span class="card-center">${card.suit}</span>
    ${badge}
  `

  if (playable) {
    return `<button class="${classes}" type="button" data-action="select-card" data-card-id="${card.id}" aria-label="${cardLabel(card)}" aria-pressed="${selected}">${inner}</button>`
  }
  return `<div class="${classes}" data-table-card-id="${card.id}" aria-label="${cardLabel(card)}">${inner}</div>`
}

function clearTimers() {
  if (timerId) {
    clearInterval(timerId)
    timerId = null
  }
  if (aiId) {
    clearTimeout(aiId)
    aiId = null
  }
  if (shuffleTimerId) {
    clearTimeout(shuffleTimerId)
    shuffleTimerId = null
  }
}

function abortActiveMatch() {
  if (matchAbort) {
    matchAbort.abort()
    matchAbort = null
  }
  clearTimers()
  if (dom?.fxLayer) clearFxLayer(dom.fxLayer)
  isAnimating = false
}

function syncTimerUi() {
  if (dom?.clock) {
    dom.clock.textContent = formatClock(secondsLeft)
    dom.clock.classList.toggle('is-warning', timerStatus !== 'idle' && secondsLeft <= 30)
    dom.clock.classList.toggle('is-paused', timerStatus === 'paused')
    dom.clock.classList.toggle('is-idle', timerStatus === 'idle')
  }
  if (dom?.timerToggle) {
    const isRunning = timerStatus === 'running'
    const isPaused = timerStatus === 'paused'
    const isIdle = timerStatus === 'idle'
    dom.timerToggle.disabled = isIdle
    dom.timerToggle.classList.toggle('is-paused', isPaused)
    dom.timerToggle.classList.toggle('is-running', isRunning)
    dom.timerToggle.textContent = isRunning ? '⏸' : '▶'
    dom.timerToggle.setAttribute(
      'aria-label',
      isIdle
        ? 'يبدأ التايمر تلقائياً عند نزول أول كارت'
        : isRunning
          ? 'إيقاف التايمر مؤقتاً'
          : 'تشغيل التايمر واستكمال اللعب'
    )
    dom.timerToggle.setAttribute(
      'title',
      isIdle
        ? 'يبدأ التايمر عند لعب أول كارت'
        : isRunning
          ? 'إيقاف مؤقت'
          : 'تشغيل'
    )
  }
}

function syncClock() {
  if (timerStatus !== 'running' || !matchEndTime || state.phase !== 'playing') return
  remainingMs = Math.max(0, matchEndTime - Date.now())
  secondsLeft = Math.ceil(remainingMs / 1000)
  syncTimerUi()

  if (remainingMs <= 0) {
    endGame('timeout')
  }
}

function resetTimer() {
  if (timerId) {
    clearInterval(timerId)
    timerId = null
  }
  timerStatus = 'idle'
  matchEndTime = 0
  remainingMs = MATCH_DURATION_SECONDS * 1000
  secondsLeft = MATCH_DURATION_SECONDS
  syncTimerUi()
}

function startOrResumeTimer() {
  if (state.phase !== 'playing' || timerStatus === 'running') return
  if (remainingMs <= 0) {
    endGame('timeout')
    return
  }
  if (timerId) clearInterval(timerId)
  matchEndTime = Date.now() + remainingMs
  timerStatus = 'running'
  secondsLeft = Math.ceil(remainingMs / 1000)
  syncTimerUi()
  timerId = setInterval(syncClock, 250)
}

function pauseTimer() {
  if (state.phase !== 'playing' || timerStatus !== 'running') return
  remainingMs = Math.max(0, matchEndTime - Date.now())
  matchEndTime = 0
  secondsLeft = Math.ceil(remainingMs / 1000)
  timerStatus = 'paused'
  if (timerId) {
    clearInterval(timerId)
    timerId = null
  }
  if (aiId) {
    clearTimeout(aiId)
    aiId = null
  }
  syncTimerUi()
  if (!isAnimating) {
    updateBoard()
  } else {
    setMessage(
      `تم إيقاف التايمر عند ${formatClock(secondsLeft)}`,
      'paused'
    )
  }
}

function toggleTimer() {
  if (state.phase !== 'playing') return
  if (timerStatus === 'idle') {
    setMessage('يبدأ التايمر تلقائياً أول ما تنزل أول كارت', 'action')
    return
  }
  if (timerStatus === 'running') {
    pauseTimer()
    return
  }
  // Resuming from paused
  startOrResumeTimer()
  updateBoard()
  if (state.turn === 'opponent' && !isAnimating) {
    scheduleAi()
  }
}

function renderStartScreen() {
  abortActiveMatch()
  dom = null
  state.phase = 'start'

  app.innerHTML = `
    <main class="start-screen">
      <div class="start-orb orb-one"></div>
      <div class="start-orb orb-two"></div>
      <section class="start-card">
        <div class="logo-mark" aria-hidden="true"><span>♠</span></div>
        <p class="start-kicker">لعبة الورق المصرية الأصيلة</p>
        <h1>البصرة</h1>
        <p class="start-subtitle">كوتشينة حقيقية من 52 ورقة، خصم ذكي، حساب جمع تلقائي، وتحدي 3 دقائق.</p>
        <div class="start-options">
          <button type="button" class="option-toggle${settings.sound ? ' is-on' : ''}" data-action="toggle-sound" aria-pressed="${settings.sound}">
            <span>الصوت</span><i></i>
          </button>
          <button type="button" class="option-toggle${settings.animation ? ' is-on' : ''}" data-action="toggle-animation" aria-pressed="${settings.animation}">
            <span>الحركة</span><i></i>
          </button>
        </div>
        <button type="button" class="start-button" data-action="start-game">
          <span>Start Game · ابدأ اللعبة</span><b>←</b>
        </button>
      </section>
    </main>
  `
}

async function runShuffleAndStart() {
  abortActiveMatch()
  dom = null
  matchAbort = new AbortController()
  const signal = matchAbort.signal
  state.phase = 'shuffle'

  // Build real 52-card deck and verify integrity before shuffling
  let deck = createDeck()
  const integrityBefore = verifyDeckIntegrity(deck)

  app.innerHTML = `
    <main class="shuffle-screen">
      <div class="shuffle-content">
        <div class="shuffle-stack" data-shuffle-stack>
          <span class="deck-half left-half"></span>
          <span class="deck-half right-half"></span>
          <span class="deck-card c1"></span>
          <span class="deck-card c2"></span>
          <span class="deck-card c3"></span>
        </div>
        <h1>تفنيط الكوتشينة</h1>
        <p data-shuffle-status>تجهيز ${integrityBefore.uniqueCount} ورقة فريدة...</p>
        <div class="shuffle-meta">
          <span data-shuffle-count>${integrityBefore.count} ورقة</span>
          <span data-shuffle-pass>المرحلة 0 / 3</span>
        </div>
      </div>
    </main>
  `

  const statusEl = app.querySelector('[data-shuffle-status]')
  const passEl = app.querySelector('[data-shuffle-pass]')
  const stackEl = app.querySelector('[data-shuffle-stack]')

  playSound('shuffle', settings.sound)

  // Perform 3 real Fisher-Yates shuffle passes on the actual deck array
  const passes = 3
  for (let p = 1; p <= passes; p += 1) {
    deck = shuffleDeck(deck)
    if (passEl) passEl.textContent = `تفنيط ${p} / ${passes}`
    if (statusEl) {
      const sample = deck.slice(0, 3).map((c) => `${c.rank}${c.suit}`).join(' · ')
      statusEl.textContent = `خلط عشوائي فعلي (${sample})`
    }
    if (stackEl) {
      stackEl.classList.remove('is-riffle')
      // trigger reflow so riffle replays cleanly each pass
      void stackEl.offsetWidth
      stackEl.classList.add('is-riffle')
    }
    if (settings.animation) {
      const ok = await waitMs(460, signal)
      if (!ok) return
    }
  }

  const verified = verifyDeckIntegrity(deck)
  if (!verified.ok) {
    deck = shuffleDeck(createDeck())
  }

  if (statusEl) statusEl.textContent = 'توزيع 4 أوراق لكل لاعب و4 على الطاولة...'
  if (settings.animation) {
    const ok = await waitMs(320, signal)
    if (!ok) return
  }

  // Create real state using the shuffled 52-card deck (40 remain in deck)
  state = createInitialState(deck)
  state.phase = 'playing'
  selectedCardId = null
  isAnimating = false

  renderGameShell()
  resetTimer()
  updateBoard()
  playSound('deal', settings.sound)
}

function renderGameShell() {
  app.innerHTML = `
    <main class="game-screen">
      <header class="game-header">
        <div class="game-brand">
          <span>♠</span>
          <b>البصرة</b>
        </div>
        <div class="clock-group">
          <div class="game-clock is-idle" data-timer aria-live="off">${formatClock(secondsLeft)}</div>
          <button
            type="button"
            class="timer-toggle"
            data-action="toggle-timer"
            data-timer-toggle
            disabled
            aria-label="يبدأ التايمر تلقائياً عند نزول أول كارت"
            title="يبدأ التايمر عند لعب أول كارت"
          >▶</button>
        </div>
        <div class="header-controls">
          <button type="button" class="header-action${settings.sound ? ' is-active' : ''}" data-action="toggle-sound" aria-label="تشغيل أو إيقاف الصوت" title="الصوت">${settings.sound ? '♪' : '🔇'}</button>
          <button type="button" class="header-action${settings.animation ? ' is-active' : ''}" data-action="toggle-animation" aria-label="تشغيل أو إيقاف الحركة" title="الأنيميشن">✦</button>
          <button type="button" class="header-action" data-action="start-game" aria-label="إعادة تشغيل المباراة" title="إعادة اللعب">↻</button>
        </div>
      </header>

      <section class="game-layout">
        <aside class="score-panel opponent-score">
          <div class="avatar opponent-avatar">ح</div>
          <div class="score-identity">
            <small>المعلم حسن</small>
            <strong data-opponent-score>0</strong>
          </div>
          <div class="score-detail">
            <span><b data-opponent-captured-count>0</b> ورقة</span>
            <span><b data-opponent-basras>0</b> بصرة</span>
          </div>
          <div class="pile-box opponent-pile" data-opponent-pile aria-label="كومة أوراق الخصم">
            <div class="pile-stack"></div>
            <span data-opponent-pile-label>0 كسب</span>
          </div>
        </aside>

        <div class="play-area">
          <div class="opponent-hand" data-opponent-hand aria-label="يد الخصم"></div>

          <div class="table-zone" data-table-zone>
            <div class="deck-counter" data-deck-counter aria-label="الأوراق المتبقية في الكوتشينة">
              <div class="mini-deck-visual" aria-hidden="true"></div>
              <span>الكوتشينة</span>
              <strong data-deck-count>40</strong>
            </div>

            <div class="table-equation" data-table-equation hidden></div>

            <div class="table-cards" data-table-cards aria-label="أوراق الطاولة"></div>

            <div class="table-count">
              <b data-table-count>4</b> على الطاولة
            </div>
          </div>

          <div class="turn-message" data-turn-message aria-live="polite"></div>

          <div class="player-hand" data-player-hand aria-label="يد اللاعب"></div>
        </div>

        <aside class="score-panel player-score">
          <div class="avatar player-avatar">أ</div>
          <div class="score-identity">
            <small>أنت</small>
            <strong data-player-score>0</strong>
          </div>
          <div class="score-detail">
            <span><b data-player-captured-count>0</b> ورقة</span>
            <span><b data-player-basras>0</b> بصرة</span>
          </div>
          <div class="pile-box player-pile" data-player-pile aria-label="كومة أوراقك">
            <div class="pile-stack"></div>
            <span data-player-pile-label>0 كسب</span>
          </div>
        </aside>
      </section>

      <div class="fx-layer" data-fx-layer aria-hidden="true"></div>
    </main>
  `

  dom = {
    clock: app.querySelector('[data-timer]'),
    timerToggle: app.querySelector('[data-timer-toggle]'),
    opponentHand: app.querySelector('[data-opponent-hand]'),
    playerHand: app.querySelector('[data-player-hand]'),
    tableZone: app.querySelector('[data-table-zone]'),
    tableCards: app.querySelector('[data-table-cards]'),
    tableEquation: app.querySelector('[data-table-equation]'),
    tableCount: app.querySelector('[data-table-count]'),
    deckCount: app.querySelector('[data-deck-count]'),
    deckCounter: app.querySelector('[data-deck-counter]'),
    turnMessage: app.querySelector('[data-turn-message]'),
    opponentScore: app.querySelector('[data-opponent-score]'),
    opponentCaptured: app.querySelector('[data-opponent-captured-count]'),
    opponentBasras: app.querySelector('[data-opponent-basras]'),
    opponentPile: app.querySelector('[data-opponent-pile]'),
    opponentPileLabel: app.querySelector('[data-opponent-pile-label]'),
    playerScore: app.querySelector('[data-player-score]'),
    playerCaptured: app.querySelector('[data-player-captured-count]'),
    playerBasras: app.querySelector('[data-player-basras]'),
    playerPile: app.querySelector('[data-player-pile]'),
    playerPileLabel: app.querySelector('[data-player-pile-label]'),
    fxLayer: app.querySelector('[data-fx-layer]'),
    soundBtn: app.querySelector('.header-action[data-action="toggle-sound"]'),
    animBtn: app.querySelector('.header-action[data-action="toggle-animation"]'),
  }
}

function setEquationBadge(text, special = null) {
  if (!dom?.tableEquation) return
  if (!text) {
    dom.tableEquation.hidden = true
    dom.tableEquation.textContent = ''
    dom.tableEquation.className = 'table-equation'
    return
  }
  dom.tableEquation.hidden = false
  dom.tableEquation.textContent = text
  dom.tableEquation.className = `table-equation${special ? ` is-${special}` : ''}`
}

function setMessage(text, tone = '') {
  if (!dom?.turnMessage) return
  dom.turnMessage.textContent = text
  dom.turnMessage.className = `turn-message${tone ? ` is-${tone}` : ''}`
}

function pulsePile(pileEl) {
  if (!pileEl) return
  pileEl.classList.remove('is-bump')
  void pileEl.offsetWidth
  pileEl.classList.add('is-bump')
}

function flashScoreGain(owner, points, isBasra) {
  if (!dom || points <= 0) return
  const scoreEl = owner === 'player' ? dom.playerScore : dom.opponentScore
  const panelEl = scoreEl?.closest('.score-panel')
  if (!scoreEl || !panelEl) return

  scoreEl.classList.remove('is-score-flash')
  void scoreEl.offsetWidth
  scoreEl.classList.add('is-score-flash')

  const existing = panelEl.querySelector('.score-gain-pop')
  if (existing) existing.remove()

  const pop = document.createElement('span')
  pop.className = `score-gain-pop${isBasra ? ' is-basra' : ''}`
  pop.textContent = isBasra ? `+${points} بصرة!` : `+${points}`
  panelEl.appendChild(pop)
  setTimeout(() => {
    pop.remove()
  }, 1100)
}

function updateBoard({
  highlightCaptureIds = new Set(),
  hiddenHandCardId = null,
  hiddenOwner = null,
  messageOverride = null,
  messageTone = '',
} = {}) {
  if (!dom) return

  const player = getScoreBreakdown(state, 'player')
  const opponent = getScoreBreakdown(state, 'opponent')

  dom.playerScore.textContent = String(player.score)
  dom.playerCaptured.textContent = String(player.captured)
  dom.playerBasras.textContent = String(player.basras)
  dom.playerPileLabel.textContent = `${player.captured} كسب`
  dom.playerPile.classList.toggle('has-cards', player.captured > 0)

  dom.opponentScore.textContent = String(opponent.score)
  dom.opponentCaptured.textContent = String(opponent.captured)
  dom.opponentBasras.textContent = String(opponent.basras)
  dom.opponentPileLabel.textContent = `${opponent.captured} كسب`
  dom.opponentPile.classList.toggle('has-cards', opponent.captured > 0)

  dom.deckCount.textContent = String(state.deck.length)
  dom.deckCounter.classList.toggle('is-empty', state.deck.length === 0)
  dom.tableCount.textContent = String(state.table.length)

  // Opponent hand (backs only)
  dom.opponentHand.innerHTML = state.opponent.length
    ? state.opponent
        .map((card) => {
          const isHidden = hiddenOwner === 'opponent' && card.id === hiddenHandCardId
          return isHidden
            ? '<div class="card card-back is-ghost" aria-hidden="true"></div>'
            : cardMarkup(null, { back: true })
        })
        .join('')
    : '<span class="empty-hand">بانتظار التوزيع القادم</span>'

  // Determine preview capture targets for selected player card
  const selectedCard = selectedCardId && state.turn === 'player' && !isAnimating
    ? state.player.find((c) => c.id === selectedCardId)
    : null
  const previewPlan = selectedCard && isLegalPlay(selectedCard, state.table)
    ? findCapturePlan(selectedCard, state.table)
    : null
  const previewIds = new Set(previewPlan ? previewPlan.captures.map((c) => c.id) : [])

  // Table cards
  dom.tableCards.innerHTML = state.table.length
    ? state.table
        .map((card) =>
          cardMarkup(card, {
            table: true,
            preview: previewIds.has(card.id) && !highlightCaptureIds.has(card.id),
            captureTarget: highlightCaptureIds.has(card.id),
          })
        )
        .join('')
    : '<span class="empty-table">الطاولة فارغة</span>'

  // Player hand
  dom.playerHand.innerHTML = state.player.length
    ? state.player
        .map((card) => {
          if (hiddenOwner === 'player' && card.id === hiddenHandCardId) {
            return `<div class="card is-ghost" aria-hidden="true"></div>`
          }
          return cardMarkup(card, {
            playable: true,
            selected: card.id === selectedCardId,
            illegal: !isLegalPlay(card, state.table),
          })
        })
        .join('')
    : '<span class="empty-hand">بانتظار التوزيع القادم</span>'

  // Equation preview when player selected a card
  if (!isAnimating) {
    if (previewPlan && previewPlan.captures.length > 0) {
      const hint = previewPlan.wouldBasra
        ? `بصرة! +10 · ${previewPlan.equationText}`
        : `${previewPlan.equationText} (+${previewPlan.captures.length})`
      setEquationBadge(hint, previewPlan.special || (previewPlan.wouldBasra ? 'basra' : null))
    } else {
      setEquationBadge('')
    }
  }

  // Turn / action message
  if (messageOverride !== null) {
    setMessage(messageOverride, messageTone)
  } else if (isAnimating) {
    // preserve active action message during animation
  } else if (selectedCard) {
    if (timerStatus === 'paused') {
      setMessage('اضغط مرة أخرى للعب واستكمال التايمر تلقائياً', 'action')
    } else if (previewPlan && previewPlan.captures.length > 0) {
      setMessage('اضغط مرة أخرى على نفس الكارت للعب وتأكيد الأكل', 'action')
    } else {
      setMessage('اضغط مرة أخرى على نفس الكارت لإنزاله على الطاولة', 'action')
    }
  } else if (timerStatus === 'paused') {
    if (state.turn === 'player') {
      setMessage(`التايمر متوقف عند ${formatClock(secondsLeft)} — العب كارتك لاستئنافه أو اضغط ▶`, 'paused')
    } else {
      setMessage(`التايمر متوقف عند ${formatClock(secondsLeft)} في دور الخصم — اضغط ▶ للتشغيل`, 'paused')
    }
  } else if (state.turn === 'player') {
    setMessage(
      timerStatus === 'idle'
        ? 'دورك — يبدأ التايمر مع أول كارت تنزله'
        : 'دورك — اختر كارتك'
    )
  } else {
    setMessage('المعلم حسن يفكر...')
  }
}

function endGame(reason = 'deck_empty') {
  if (state.phase === 'ended') return
  abortActiveMatch()

  const summary = finalizeMatch(state, reason)
  state = summary.state
  dom = null

  playSound('end', settings.sound)

  const title = summary.winner === 'player'
    ? 'فوزك! ملك الطاولة'
    : summary.winner === 'opponent'
      ? 'المعلم حسن فاز بالمباراة'
      : 'تعادل محترم'

  const reasonText = reason === 'timeout'
    ? 'انتهى الوقت (00:00)'
    : reason === 'no_legal_moves'
      ? 'توقفت الجولة لعدم وجود حركات قانونية'
      : 'انتهت جميع أوراق الكوتشينة (52 ورقة)'

  app.innerHTML = `
    <main class="results-screen">
      <section class="result-card">
        <div class="result-badge-icon" aria-hidden="true">♠</div>
        <p class="start-kicker">${reasonText}</p>
        <h1>${title}</h1>

        <div class="final-score">
          <div class="final-side${summary.winner === 'player' ? ' is-winner' : ''}">
            <small>أنت</small>
            <strong>${summary.player.score}</strong>
            <span>${summary.player.captured} ورقة · ${summary.player.basras} بصرة</span>
            <em class="score-sub">أكل: +${summary.player.capturePoints} · بصرة: +${summary.player.basraPoints}${summary.player.mostCardsBonus ? ` · كوم: +${summary.player.mostCardsBonus}` : ''}</em>
          </div>
          <div class="score-divider">VS</div>
          <div class="final-side${summary.winner === 'opponent' ? ' is-winner' : ''}">
            <small>المعلم حسن</small>
            <strong>${summary.opponent.score}</strong>
            <span>${summary.opponent.captured} ورقة · ${summary.opponent.basras} بصرة</span>
            <em class="score-sub">أكل: +${summary.opponent.capturePoints} · بصرة: +${summary.opponent.basraPoints}${summary.opponent.mostCardsBonus ? ` · كوم: +${summary.opponent.mostCardsBonus}` : ''}</em>
          </div>
        </div>

        <div class="results-actions">
          <button type="button" class="start-button" data-action="start-game">
            <span>Play Again · العب مرة أخرى</span><b>↻</b>
          </button>
          <button type="button" class="secondary-button" data-action="go-home">
            العودة للشاشة الرئيسية
          </button>
        </div>
      </section>
    </main>
  `
}

function getCardCenterTargetRect(sourceWidth = 68, sourceHeight = 94) {
  const zoneRect = dom.tableZone.getBoundingClientRect()
  return {
    left: zoneRect.left + zoneRect.width / 2 - sourceWidth / 2,
    top: zoneRect.top + zoneRect.height / 2 - sourceHeight / 2,
    width: sourceWidth,
    height: sourceHeight,
  }
}

async function executeTurnPlay(owner, cardId) {
  if (state.phase !== 'playing' || isAnimating || remainingMs <= 0) return
  if (!matchAbort) matchAbort = new AbortController()
  const signal = matchAbort.signal

  const isPlayer = owner === 'player'
  const card = (isPlayer ? state.player : state.opponent).find((c) => c.id === cardId)
  if (!card) return

  if (!isLegalPlay(card, state.table)) {
    playSound('error', settings.sound)
    setMessage('ممنوع إنزال الولد (J) على طاولة فارغة دون أكل الأوراق!', 'error')
    selectedCardId = null
    updateBoard({ messageOverride: 'ممنوع إنزال الولد (J) على طاولة فارغة دون أكل الأوراق!', messageTone: 'error' })
    return
  }

  // Opponent must not play while paused
  if (!isPlayer && timerStatus !== 'running') return

  // Capture source DOM coordinates before updating data/DOM
  const handIndex = (isPlayer ? state.player : state.opponent).findIndex((c) => c.id === cardId)
  const sourceBtn = isPlayer
    ? dom.playerHand.querySelector(`[data-card-id="${cardId}"]`)
    : dom.opponentHand.children[handIndex] || dom.opponentHand.firstElementChild
  const fromRect = sourceBtn ? sourceBtn.getBoundingClientRect() : null
  const tableCardsSnapshot = state.table.slice()
  const capturedRectMap = new Map()
  for (const tableCard of tableCardsSnapshot) {
    const el = dom.tableCards.querySelector(`[data-table-card-id="${tableCard.id}"]`)
    if (el) capturedRectMap.set(tableCard.id, el.getBoundingClientRect())
  }

  // 1) Update pure game state FIRST (animations never mutate data!)
  const result = playCard(state, cardId, owner)
  if (!result.ok) {
    playSound('error', settings.sound)
    setMessage(result.reason, 'error')
    return
  }

  // Start timer on player's first card, or auto-resume if paused on player's turn
  if (isPlayer && (timerStatus === 'idle' || timerStatus === 'paused')) {
    startOrResumeTimer()
  }

  const nextState = result.state
  selectedCardId = null
  isAnimating = true

  // Temporarily remove played card visually from hand while it flies
  const actorLabel = isPlayer ? 'لعبت' : 'المعلم حسن لعب'
  const cardFlyHtml = cardMarkup(result.card, { table: true })
  const centerRect = getCardCenterTargetRect(72, 100)

  if (settings.animation && fromRect && dom.fxLayer) {
    // Stage 1: Hide original card slot and fly card from hand to table (250ms)
    if (sourceBtn) sourceBtn.classList.add('is-ghost')
    setMessage(`${actorLabel} ${cardLabel(result.card)}`, 'action')
    playSound('play', settings.sound)
    const flyingNode = await flyCardToRect({
      fxLayer: dom.fxLayer,
      fromRect,
      toRect: centerRect,
      cardHtml: cardFlyHtml,
      durationMs: 250,
      extraClass: isPlayer ? 'from-player' : 'from-opponent',
      keepNode: result.captured,
      signal,
    })
    if (signal.aborted) return

    if (result.captured) {
      // Stage 2: Highlight captured table cards & wait 500ms so player sees the exact match
      const captureIds = new Set(result.captures.map((c) => c.id))
      updateBoard({
        highlightCaptureIds: captureIds,
        hiddenHandCardId: cardId,
        hiddenOwner: owner,
        messageOverride: result.basra
          ? `بصرة! ${cardLabel(result.card)} أكل كل أوراق الطاولة (+10 نقاط)`
          : `${actorLabel} ${cardLabel(result.card)} ← أكل ${result.captures.length} ${result.captures.length === 1 ? 'ورقة' : 'ورقات'} (+${result.pointsEarned})`,
        messageTone: result.basra ? 'basra' : 'action',
      })
      setEquationBadge(result.equationText, result.special || (result.basra ? 'basra' : null))
      playSound(result.basra ? 'basra' : 'capture', settings.sound)

      if (result.basra) {
        spawnBasraBurst(dom.tableZone)
      }

      const okWait = await waitMs(500, signal)
      if (!okWait) {
        if (flyingNode) flyingNode.remove()
        return
      }

      // Stage 3: Gather captured cards onto the played card and fly bundle to pile
      if (flyingNode) flyingNode.remove()
      const pileEl = isPlayer ? dom.playerPile : dom.opponentPile
      const pileRect = pileEl ? pileEl.getBoundingClientRect() : centerRect
      const capturedEntries = result.captures
        .map((c) => ({
          rect: capturedRectMap.get(c.id),
          html: cardMarkup(c, { table: true }),
        }))
        .filter((entry) => Boolean(entry.rect))

      await animateGatherToPile({
        fxLayer: dom.fxLayer,
        playedCenterRect: centerRect,
        capturedEntries,
        playedCardHtml: cardFlyHtml,
        pileRect,
        owner,
        signal,
      })
      if (signal.aborted) return

      pulsePile(pileEl)
    }
  } else if (result.captured) {
    playSound(result.basra ? 'basra' : 'capture', settings.sound)
    if (result.basra) spawnBasraBurst(dom.tableZone)
  } else {
    playSound('play', settings.sound)
  }

  // Commit the updated state and refresh board
  state = nextState
  isAnimating = false
  setEquationBadge('')
  updateBoard()
  if (result.captured) {
    flashScoreGain(owner, result.pointsEarned, result.basra)
  }

  const statusAfter = result.basra
    ? isPlayer
      ? 'بصرة لك! +10 نقاط'
      : 'بصرة للخصم! +10 نقاط'
    : result.captured
      ? isPlayer
        ? `أكلت ${result.captures.length} ورقات (+${result.pointsEarned})`
        : `الخصم أكل ${result.captures.length} ورقات (+${result.pointsEarned})`
      : null

  await finishTurn(isPlayer ? 'opponent' : 'player', statusAfter, signal)
}

async function finishTurn(nextTurn, statusMessage = null, signal = null) {
  if (state.phase !== 'playing' || remainingMs <= 0 || signal?.aborted) return

  // Redeal when both hands are empty
  if (state.player.length === 0 && state.opponent.length === 0) {
    if (state.deck.length > 0) {
      const dealt = dealNextHands(state)
      state = dealt.state
      playSound('deal', settings.sound)
      updateBoard({
        messageOverride: `تم توزيع 4 ورقات جديدة (المتبقي: ${state.deck.length})`,
        messageTone: 'action',
      })
      if (settings.animation) {
        const ok = await waitMs(360, signal)
        if (!ok) return
      }
    } else {
      endGame('deck_empty')
      return
    }
  }

  // Rare deadlock guard: if active player holds ONLY Jack(s) on an empty table
  const nextHand = nextTurn === 'player' ? state.player : state.opponent
  if (!hasAnyLegalPlay(nextHand, state.table)) {
    const otherTurn = nextTurn === 'player' ? 'opponent' : 'player'
    const otherHand = otherTurn === 'player' ? state.player : state.opponent
    if (!hasAnyLegalPlay(otherHand, state.table)) {
      endGame('no_legal_moves')
      return
    }
    state = { ...state, turn: otherTurn }
    updateBoard({
      messageOverride: 'لا توجد أوراق لأكلها بالولد (J) — ينتقل الدور',
      messageTone: 'error',
    })
    if (otherTurn === 'opponent' && timerStatus === 'running') scheduleAi()
    return
  }

  state = { ...state, turn: nextTurn }
  updateBoard({
    messageOverride: timerStatus === 'paused' ? null : statusMessage,
    messageTone: timerStatus === 'paused' ? 'paused' : (statusMessage ? 'action' : ''),
  })

  if (nextTurn === 'opponent' && timerStatus === 'running') {
    scheduleAi()
  }
}

function scheduleAi() {
  if (aiId) clearTimeout(aiId)
  if (state.phase !== 'playing' || timerStatus !== 'running' || remainingMs <= 0) return

  aiId = setTimeout(() => {
    aiId = null
    if (
      state.phase !== 'playing' ||
      state.turn !== 'opponent' ||
      timerStatus !== 'running' ||
      isAnimating ||
      remainingMs <= 0
    ) {
      return
    }
    const aiCard = chooseAiCard(state)
    if (!aiCard) {
      finishTurn('player', null, matchAbort?.signal)
      return
    }
    executeTurnPlay('opponent', aiCard.id)
  }, settings.animation ? 650 : 220)
}

function handleCardClick(cardId) {
  if (state.phase !== 'playing' || isAnimating || state.turn !== 'player' || remainingMs <= 0) return

  const card = state.player.find((c) => c.id === cardId)
  if (!card) return

  if (!isLegalPlay(card, state.table)) {
    playSound('error', settings.sound)
    selectedCardId = null
    updateBoard({
      messageOverride: 'ممنوع إنزال الولد (J) على طاولة فارغة دون أكل الأوراق!',
      messageTone: 'error',
    })
    return
  }

  // Click 1: select & lift card with glow + preview captures
  if (selectedCardId !== cardId) {
    selectedCardId = cardId
    playSound('select', settings.sound)
    updateBoard()
    return
  }

  // Click 2 on same card: confirm & play!
  executeTurnPlay('player', cardId)
}

function toggleSound() {
  settings.sound = !settings.sound
  localStorage.setItem('basra_sound', String(settings.sound))
  if (state.phase === 'start') {
    renderStartScreen()
  } else if (dom?.soundBtn) {
    dom.soundBtn.textContent = settings.sound ? '♪' : '🔇'
    dom.soundBtn.classList.toggle('is-active', settings.sound)
  }
}

function toggleAnimation() {
  settings.animation = !settings.animation
  localStorage.setItem('basra_animation', String(settings.animation))
  if (state.phase === 'start') {
    renderStartScreen()
  } else if (dom?.animBtn) {
    dom.animBtn.classList.toggle('is-active', settings.animation)
  }
}

app.addEventListener('click', (event) => {
  const control = event.target.closest('[data-action]')
  if (!control) {
    // Clicking empty table/background deselects currently selected card
    if (state.phase === 'playing' && selectedCardId && !isAnimating && event.target.closest('.table-zone')) {
      selectedCardId = null
      updateBoard()
    }
    return
  }

  const action = control.dataset.action
  if (action === 'start-game') runShuffleAndStart()
  else if (action === 'go-home') renderStartScreen()
  else if (action === 'select-card') handleCardClick(control.dataset.cardId)
  else if (action === 'toggle-timer') toggleTimer()
  else if (action === 'toggle-sound') toggleSound()
  else if (action === 'toggle-animation') toggleAnimation()
})

window.addEventListener('beforeunload', abortActiveMatch)
renderStartScreen()
