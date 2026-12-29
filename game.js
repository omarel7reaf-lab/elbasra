export const SUITS = ['♠', '♥', '♦', '♣']
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']
export const BASRA_POINTS = 10
export const MOST_CARDS_BONUS = 3
export const MATCH_DURATION_SECONDS = 180

export function cardValue(rank) {
  if (rank === 'A') return 1
  if (rank === 'J' || rank === 'Q' || rank === 'K') return null
  const num = Number(rank)
  return Number.isInteger(num) && num >= 2 && num <= 10 ? num : null
}

export function isJack(card) {
  return Boolean(card && card.rank === 'J')
}

export function isDiamondSeven(card) {
  return Boolean(card && card.rank === '7' && card.suit === '♦')
}

export function isRedSuit(suit) {
  return suit === '♥' || suit === '♦'
}

export function createDeck() {
  const deck = []
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({
        id: `${rank}-${suit}`,
        rank,
        suit,
        value: cardValue(rank),
      })
    }
  }
  return deck
}

/**
 * Real Fisher-Yates shuffle returning a new array with identical elements.
 */
export function shuffleDeck(cards, rng = Math.random) {
  const next = cards.slice()
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1))
    const temp = next[i]
    next[i] = next[j]
    next[j] = temp
  }
  return next
}

export function verifyDeckIntegrity(cards) {
  const ids = new Set()
  for (const card of cards) {
    if (card && card.id) ids.add(card.id)
  }
  return {
    ok: cards.length === 52 && ids.size === 52,
    count: cards.length,
    uniqueCount: ids.size,
  }
}

/**
 * Finds disjoint subsets (size >= 2) of numeric candidate table cards summing to `target`,
 * maximizing total captured cards.
 */
function findMaxDisjointSumGroups(candidates, target) {
  const n = candidates.length
  if (n < 2 || target === null || target <= 1) return []

  if (n <= 14) {
    const validSubsets = []
    const totalMasks = 1 << n

    for (let mask = 1; mask < totalMasks; mask += 1) {
      let sum = 0
      let count = 0
      const indices = []
      for (let i = 0; i < n; i += 1) {
        if (mask & (1 << i)) {
          sum += candidates[i].val
          count += 1
          indices.push(candidates[i].tableIndex)
          if (sum > target) break
        }
      }
      if (sum === target && count >= 2) {
        validSubsets.push({ mask, count, indices })
      }
    }

    if (validSubsets.length === 0) return []

    // Sort larger subsets first for faster branch-and-bound pruning
    validSubsets.sort((a, b) => b.count - a.count)

    let bestCount = 0
    let bestGroups = []

    function search(startIdx, usedMask, currentCount, currentGroups) {
      if (currentCount > bestCount) {
        bestCount = currentCount
        bestGroups = currentGroups.slice()
      }
      if (startIdx >= validSubsets.length) return

      let upperBound = currentCount
      for (let k = startIdx; k < validSubsets.length; k += 1) {
        if ((validSubsets[k].mask & usedMask) === 0) {
          upperBound += validSubsets[k].count
        }
      }
      if (upperBound <= bestCount) return

      for (let k = startIdx; k < validSubsets.length; k += 1) {
        const sub = validSubsets[k]
        if ((sub.mask & usedMask) === 0) {
          currentGroups.push(sub.indices)
          search(k + 1, usedMask | sub.mask, currentCount + sub.count, currentGroups)
          currentGroups.pop()
        }
      }
    }

    search(0, 0, 0, [])
    return bestGroups
  }

  // Fallback for unusually large tables (> 14 numeric cards): greedy disjoint pairs/triples
  const used = new Set()
  const groups = []
  for (let i = 0; i < n; i += 1) {
    if (used.has(i)) continue
    for (let j = i + 1; j < n; j += 1) {
      if (used.has(j)) continue
      if (candidates[i].val + candidates[j].val === target) {
        used.add(i)
        used.add(j)
        groups.push([candidates[i].tableIndex, candidates[j].tableIndex])
        break
      }
    }
  }
  return groups
}

/**
 * Computes exact legal captures and matched groups for `card` against `table`.
 * Supports:
 * - J (Jack): captures all cards on non-empty table (no Basra).
 * - 7♦ (Seven of Diamonds): captures all cards on non-empty table (counts as Basra).
 * - Q / K: captures matching rank only (never numeric sums).
 * - A..10: captures exact value matches + maximum disjoint sum groups.
 */
export function findCapturePlan(card, table) {
  if (!card || !Array.isArray(table) || table.length === 0) {
    return {
      captures: [],
      groups: [],
      special: null,
      wouldBasra: false,
      equationText: '',
    }
  }

  if (isJack(card)) {
    const all = table.slice()
    return {
      captures: all,
      groups: [all],
      special: 'jack',
      wouldBasra: false,
      equationText: `الولد (J) يأكل ${all.length} ${all.length === 1 ? 'ورقة' : 'ورقات'}`,
    }
  }

  if (isDiamondSeven(card)) {
    const all = table.slice()
    return {
      captures: all,
      groups: [all],
      special: 'diamond-seven',
      wouldBasra: true,
      equationText: `سبعة الديناري (7♦) تأكل الطاولة!`,
    }
  }

  const target = cardValue(card.rank)
  const groups = []
  const usedTableIndices = new Set()

  if (target === null) {
    // Face cards (Q, K): match exact rank only
    for (let i = 0; i < table.length; i += 1) {
      if (table[i].rank === card.rank) {
        groups.push([table[i]])
        usedTableIndices.add(i)
      }
    }
  } else {
    // Numeric cards (A=1..10): direct matches first
    const remainingCandidates = []
    for (let i = 0; i < table.length; i += 1) {
      const val = cardValue(table[i].rank)
      if (val === target) {
        groups.push([table[i]])
        usedTableIndices.add(i)
      } else if (val !== null && val < target) {
        remainingCandidates.push({ tableIndex: i, val })
      }
    }

    const sumGroupIndices = findMaxDisjointSumGroups(remainingCandidates, target)
    for (const indexList of sumGroupIndices) {
      const groupCards = []
      for (const tableIndex of indexList) {
        groupCards.push(table[tableIndex])
        usedTableIndices.add(tableIndex)
      }
      groups.push(groupCards)
    }
  }

  const captures = table.filter((_, idx) => usedTableIndices.has(idx))
  const wouldBasra = captures.length > 0 && captures.length === table.length && !isJack(card)

  const equationParts = groups.map((group) => {
    if (group.length === 1) return `${group[0].rank} = ${card.rank}`
    const left = group.map((c) => (c.rank === 'A' ? '1' : c.rank)).join(' + ')
    return `${left} = ${target}`
  })

  return {
    captures,
    groups,
    special: null,
    wouldBasra,
    equationText: equationParts.join(' · '),
  }
}

export function findCaptures(card, table) {
  return findCapturePlan(card, table).captures
}

/**
 * Jack (J) is strictly forbidden on an empty table.
 */
export function isLegalPlay(card, table) {
  if (!card) return false
  if (isJack(card)) return Array.isArray(table) && table.length > 0
  return true
}

export function hasAnyLegalPlay(hand, table) {
  return Array.isArray(hand) && hand.some((card) => isLegalPlay(card, table))
}

/**
 * Creates a fresh 52-card state:
 * 4 cards to player, 4 cards to opponent, 4 face-up cards on table (no starting Jack),
 * leaving 40 cards in the draw deck.
 */
export function createInitialState(preShuffledDeck = null, rng = Math.random) {
  let deck = Array.isArray(preShuffledDeck) && verifyDeckIntegrity(preShuffledDeck).ok
    ? preShuffledDeck.slice()
    : shuffleDeck(createDeck(), rng)

  const table = []
  const deferredJacks = []
  while (table.length < 4 && deck.length > 0) {
    const candidate = deck.shift()
    if (isJack(candidate)) {
      deferredJacks.push(candidate)
    } else {
      table.push(candidate)
    }
  }

  // Keep deck at exact 44 remaining before dealing hands, guaranteeing 52 unique cards total
  if (deferredJacks.length > 0) {
    deck = shuffleDeck([...deck, ...deferredJacks], rng)
  }

  const player = deck.splice(0, 4)
  const opponent = deck.splice(0, 4)

  return {
    deck,
    table,
    player,
    opponent,
    playerCaptured: [],
    opponentCaptured: [],
    playerCapturePoints: 0,
    opponentCapturePoints: 0,
    playerBasras: 0,
    opponentBasras: 0,
    lastCapturer: null,
    turn: 'player',
    phase: 'start',
    dealCount: 1,
    endReason: null,
    mostCardsBonusWinner: null,
  }
}

/**
 * Immutable play execution. Updates game state cleanly without mutating the input state.
 * Scoring rule:
 * - Partial capture OR Jack capture: +1 point per captured table card.
 * - Full-table clear (Basra, any non-J card including 7♦, Q, K): +10 points & +1 Basra.
 */
export function playCard(state, cardId, owner) {
  const isPlayer = owner === 'player'
  const handKey = isPlayer ? 'player' : 'opponent'
  const capturedKey = isPlayer ? 'playerCaptured' : 'opponentCaptured'
  const capturePointsKey = isPlayer ? 'playerCapturePoints' : 'opponentCapturePoints'
  const basraKey = isPlayer ? 'playerBasras' : 'opponentBasras'

  const sourceHand = state[handKey]
  const index = sourceHand.findIndex((card) => card.id === cardId)
  if (index < 0) {
    return { ok: false, reason: 'الكارت غير موجود في يد اللاعب', state }
  }

  const card = sourceHand[index]
  if (!isLegalPlay(card, state.table)) {
    return { ok: false, reason: 'ممنوع إنزال الولد (J) على طاولة فارغة دون أكل الأوراق!', state }
  }

  const nextHand = sourceHand.slice()
  nextHand.splice(index, 1)

  const plan = findCapturePlan(card, state.table)
  const captures = plan.captures

  let nextTable
  let nextCaptured = state[capturedKey].slice()
  let nextCapturePoints = state[capturePointsKey]
  let nextBasras = state[basraKey]
  let nextLastCapturer = state.lastCapturer
  let basra = false
  let pointsEarned = 0

  if (captures.length > 0) {
    const captureIds = new Set(captures.map((item) => item.id))
    nextTable = state.table.filter((item) => !captureIds.has(item.id))
    nextCaptured.push(card, ...captures)
    nextLastCapturer = owner

    basra = nextTable.length === 0 && !isJack(card)
    if (basra) {
      nextBasras += 1
      pointsEarned = BASRA_POINTS
    } else {
      nextCapturePoints += captures.length
      pointsEarned = captures.length
    }
  } else {
    nextTable = [...state.table, card]
  }

  const nextState = {
    ...state,
    [handKey]: nextHand,
    [capturedKey]: nextCaptured,
    [capturePointsKey]: nextCapturePoints,
    [basraKey]: nextBasras,
    table: nextTable,
    lastCapturer: nextLastCapturer,
  }

  return {
    ok: true,
    state: nextState,
    owner,
    card,
    captures,
    groups: plan.groups,
    special: plan.special,
    equationText: plan.equationText,
    captured: captures.length > 0,
    basra,
    pointsEarned,
  }
}

/**
 * Deals up to 4 cards to player and 4 cards to opponent from remaining deck (immutable).
 * Does NOT add cards to the table.
 */
export function dealNextHands(state) {
  if (!state.deck || state.deck.length === 0) {
    return { dealt: false, state }
  }
  const nextDeck = state.deck.slice()
  const playerCount = Math.min(4, nextDeck.length)
  const nextPlayer = [...state.player, ...nextDeck.splice(0, playerCount)]
  const opponentCount = Math.min(4, nextDeck.length)
  const nextOpponent = [...state.opponent, ...nextDeck.splice(0, opponentCount)]

  return {
    dealt: playerCount > 0 || opponentCount > 0,
    playerDealt: playerCount,
    opponentDealt: opponentCount,
    state: {
      ...state,
      deck: nextDeck,
      player: nextPlayer,
      opponent: nextOpponent,
      dealCount: (state.dealCount || 1) + 1,
    },
  }
}

export function getScoreBreakdown(state, owner) {
  const isPlayer = owner === 'player'
  const captured = isPlayer ? state.playerCaptured : state.opponentCaptured
  const basras = isPlayer ? state.playerBasras : state.opponentBasras
  const capturePoints = isPlayer ? (state.playerCapturePoints || 0) : (state.opponentCapturePoints || 0)
  const basraPoints = basras * BASRA_POINTS
  const mostCardsBonus = state.mostCardsBonusWinner === owner ? MOST_CARDS_BONUS : 0
  return {
    captured: captured.length,
    basras,
    capturePoints,
    basraPoints,
    mostCardsBonus,
    score: capturePoints + basraPoints + mostCardsBonus,
  }
}

export function calculateScore(capturePoints, basras, mostCardsBonus = 0) {
  return (capturePoints || 0) + (basras || 0) * BASRA_POINTS + (mostCardsBonus || 0)
}

/**
 * Finalizes end-of-match accounting: awards leftover table cards to `lastCapturer`,
 * awards +3 Koom bonus to whoever captured strictly more cards, and determines winner.
 */
export function finalizeMatch(state, reason = 'deck_empty') {
  let nextPlayerCaptured = state.playerCaptured.slice()
  let nextOpponentCaptured = state.opponentCaptured.slice()
  let leftoverCount = 0

  if (state.table.length > 0 && state.lastCapturer) {
    leftoverCount = state.table.length
    if (state.lastCapturer === 'player') {
      nextPlayerCaptured.push(...state.table)
    } else {
      nextOpponentCaptured.push(...state.table)
    }
  }

  let mostCardsBonusWinner = null
  if (nextPlayerCaptured.length > nextOpponentCaptured.length) {
    mostCardsBonusWinner = 'player'
  } else if (nextOpponentCaptured.length > nextPlayerCaptured.length) {
    mostCardsBonusWinner = 'opponent'
  }

  const finalState = {
    ...state,
    table: [],
    playerCaptured: nextPlayerCaptured,
    opponentCaptured: nextOpponentCaptured,
    mostCardsBonusWinner,
    phase: 'ended',
    endReason: reason,
  }

  const player = getScoreBreakdown(finalState, 'player')
  const opponent = getScoreBreakdown(finalState, 'opponent')

  let winner = 'draw'
  if (player.score > opponent.score) winner = 'player'
  else if (opponent.score > player.score) winner = 'opponent'

  return {
    state: finalState,
    winner,
    reason,
    leftoverCount,
    leftoverAwardedTo: leftoverCount > 0 ? state.lastCapturer : null,
    player,
    opponent,
  }
}

/**
 * AI opponent move selection.
 * Never looks at player's hidden hand; strictly respects `isLegalPlay`.
 */
export function chooseAiCard(state) {
  const legalCards = state.opponent.filter((card) => isLegalPlay(card, state.table))
  if (legalCards.length === 0) return null
  if (legalCards.length === 1) return legalCards[0]

  const ranked = legalCards.map((card) => {
    const plan = findCapturePlan(card, state.table)
    let priority = 0

    if (plan.captures.length > 0) {
      if (plan.wouldBasra) {
        // High priority for Basra (+10 points)
        priority = 200 + plan.captures.length * 4
        if (plan.special === 'diamond-seven') {
          // Prefer saving 7♦ only slightly less than normal card Basra
          priority -= 8
        }
      } else if (plan.special === 'jack') {
        // Save Jack for richer tables when other strong captures exist
        priority = plan.captures.length >= 3 ? 120 + plan.captures.length * 5 : 55 + plan.captures.length * 8
      } else if (plan.special === 'diamond-seven') {
        priority = 95 + plan.captures.length * 6
      } else {
        priority = 70 + plan.captures.length * 10
      }

      // Avoid leaving a single low card on table that gifts an easy Basra
      const remainingOnTable = state.table.length - plan.captures.length
      if (remainingOnTable === 1) priority -= 12
    } else {
      // Dropping onto table: never waste 7♦ or J on empty/non-capturing turn
      if (isDiamondSeven(card)) priority = -100
      else if (isJack(card)) priority = -120
      else {
        priority = -10
        // Slightly prefer dropping a duplicate rank we still hold so we might recapture next turn
        const hasDuplicate = state.opponent.some((other) => other.id !== card.id && other.rank === card.rank)
        if (hasDuplicate) priority += 14
        // Face cards on an empty table are harder to sum-capture than small numbers
        if (state.table.length === 0 && cardValue(card.rank) === null) priority += 8
      }
    }

    return { card, priority }
  })

  ranked.sort((a, b) => b.priority - a.priority)
  return ranked[0].card
}

export function formatClock(secondsLeft) {
  const clamped = Math.max(0, Math.floor(secondsLeft))
  const minutes = Math.floor(clamped / 60)
  const seconds = clamped % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}
