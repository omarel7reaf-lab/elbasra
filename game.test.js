import test from 'node:test'
import assert from 'node:assert/strict'
import {
  BASRA_POINTS,
  MOST_CARDS_BONUS,
  calculateScore,
  cardValue,
  chooseAiCard,
  createDeck,
  createInitialState,
  dealNextHands,
  finalizeMatch,
  findCapturePlan,
  formatClock,
  isLegalPlay,
  playCard,
  shuffleDeck,
  verifyDeckIntegrity,
} from './game.js'

const c = (rank, suit = '♠') => ({
  id: `${rank}-${suit}`,
  rank,
  suit,
  value: cardValue(rank),
})

test('deck has exactly 52 unique cards and Fisher-Yates preserves all cards', () => {
  const deck = createDeck()
  assert.deepEqual(verifyDeckIntegrity(deck), { ok: true, count: 52, uniqueCount: 52 })

  const shuffled = shuffleDeck(deck)
  assert.deepEqual(verifyDeckIntegrity(shuffled), { ok: true, count: 52, uniqueCount: 52 })

  // Verify actual order changed (extremely unlikely to remain identical across 52!)
  const sameOrder = deck.every((card, idx) => card.id === shuffled[idx].id)
  assert.equal(sameOrder, false)
})

test('initial deal follows 52 -> 40 -> 32 -> 24 -> 16 -> 8 -> 0 counter progression', () => {
  let state = createInitialState()
  assert.equal(state.player.length, 4)
  assert.equal(state.opponent.length, 4)
  assert.equal(state.table.length, 4)
  assert.equal(state.deck.length, 40)
  assert.equal(state.table.some((card) => card.rank === 'J'), false)

  const expectedCounts = [32, 24, 16, 8, 0]
  for (const expected of expectedCounts) {
    state = { ...state, player: [], opponent: [] }
    const dealt = dealNextHands(state)
    assert.equal(dealt.dealt, true)
    state = dealt.state
    assert.equal(state.deck.length, expected)
    assert.equal(state.player.length, 4)
    assert.equal(state.opponent.length, 4)
  }

  const noMore = dealNextHands({ ...state, player: [], opponent: [] })
  assert.equal(noMore.dealt, false)
})

test('initial table never receives any Jack even when all 4 Jacks are on top of the deck', () => {
  const fullDeck = createDeck()
  const jacks = fullDeck.filter((card) => card.rank === 'J')
  const rest = fullDeck.filter((card) => card.rank !== 'J')
  const riggedDeck = [...jacks, ...rest]

  const state = createInitialState(riggedDeck)
  assert.equal(state.table.length, 4)
  assert.equal(state.table.some((card) => card.rank === 'J'), false)
  assert.equal(state.player.length, 4)
  assert.equal(state.opponent.length, 4)
  assert.equal(state.deck.length, 40)

  const allCards = [...state.table, ...state.player, ...state.opponent, ...state.deck]
  assert.deepEqual(verifyDeckIntegrity(allCards), { ok: true, count: 52, uniqueCount: 52 })
  assert.equal(allCards.filter((card) => card.rank === 'J').length, 4)
})

test('addition-only capture handles all reported sum examples accurately', () => {
  const cases = [
    { table: [c('3', '♥'), c('7', '♣')], played: c('10', '♠'), expectedCount: 2 },
    { table: [c('4', '♠'), c('2', '♥'), c('4', '♦')], played: c('10', '♣'), expectedCount: 3 },
    { table: [c('5', '♠'), c('5', '♥')], played: c('10', '♦'), expectedCount: 2 },
    { table: [c('2', '♠'), c('3', '♥'), c('5', '♣')], played: c('10', '♠'), expectedCount: 3 },
  ]

  for (const tc of cases) {
    const plan = findCapturePlan(tc.played, tc.table)
    assert.equal(plan.captures.length, tc.expectedCount)
    assert.equal(plan.wouldBasra, true)
  }
})

test('disjoint matching captures direct match AND sum groups together', () => {
  const table = [c('10', '♥'), c('3', '♠'), c('7', '♣'), c('Q', '♦')]
  const plan = findCapturePlan(c('10', '♠'), table)
  assert.equal(plan.captures.length, 3) // 10, 3, 7 captured; Q stays!
  assert.equal(plan.wouldBasra, false)
  assert.equal(plan.captures.some((card) => card.rank === 'Q'), false)
})

test('3 captures only matching 3 when table has 3, 5, and 2', () => {
  const table = [c('3', '♠'), c('5', '♥'), c('2', '♦')]
  const res = playCard({ ...createInitialState(), table, player: [c('3', '♣')] }, '3-♣', 'player')
  assert.equal(res.ok, true)
  assert.equal(res.captures.length, 1)
  assert.equal(res.captures[0].rank, '3')
  assert.equal(res.basra, false)
  assert.equal(res.pointsEarned, 1)
  assert.deepEqual(
    res.state.table.map((card) => card.rank),
    ['5', '2']
  )
})

test('3 captures A + 2 + 3 ALL together (not only A+2 or only 3)', () => {
  const table = [c('A', '♠'), c('2', '♥'), c('3', '♦')]
  const plan = findCapturePlan(c('3', '♣'), table)
  assert.equal(plan.captures.length, 3)
  assert.equal(plan.wouldBasra, true)

  const state = {
    ...createInitialState(),
    table,
    player: [c('3', '♣')],
  }
  const res = playCard(state, '3-♣', 'player')
  assert.equal(res.ok, true)
  assert.equal(res.captures.length, 3)
  assert.equal(res.state.table.length, 0)
  assert.equal(res.basra, true)
  assert.equal(res.pointsEarned, BASRA_POINTS)
})

test('K and Q never capture each other or mix with numeric 10 sums', () => {
  const qOnK = playCard({ ...createInitialState(), table: [c('K', '♠')], player: [c('Q', '♥')] }, 'Q-♥', 'player')
  assert.equal(qOnK.ok, true)
  assert.equal(qOnK.captured, false)
  assert.equal(qOnK.captures.length, 0)
  assert.equal(qOnK.state.table.length, 2)

  const kOnQ = playCard({ ...createInitialState(), table: [c('Q', '♦')], player: [c('K', '♣')] }, 'K-♣', 'player')
  assert.equal(kOnQ.ok, true)
  assert.equal(kOnQ.captured, false)
  assert.equal(kOnQ.captures.length, 0)
  assert.equal(kOnQ.state.table.length, 2)

  const qOnSum10 = findCapturePlan(c('Q', '♠'), [c('3', '♥'), c('7', '♣')])
  assert.equal(qOnSum10.captures.length, 0)
  const kOnSum10 = findCapturePlan(c('K', '♠'), [c('5', '♥'), c('5', '♣')])
  assert.equal(kOnSum10.captures.length, 0)
  const tenOnQK = findCapturePlan(c('10', '♠'), [c('Q', '♥'), c('K', '♣')])
  assert.equal(tenOnQK.captures.length, 0)
})

test('face cards Q and K never mix into numeric sums of 10', () => {
  const table = [c('Q', '♥'), c('K', '♣'), c('7', '♠'), c('3', '♦')]
  const planTen = findCapturePlan(c('10', '♠'), table)
  assert.equal(planTen.captures.length, 2) // 7 + 3 only
  assert.equal(planTen.captures.every((card) => card.rank !== 'Q' && card.rank !== 'K'), true)

  const planQueen = findCapturePlan(c('Q', '♠'), table)
  assert.equal(planQueen.captures.length, 1)
  assert.equal(planQueen.captures[0].rank, 'Q')
})

test('Jack (J) cannot be dropped on empty table and never earns Basra', () => {
  assert.equal(isLegalPlay(c('J', '♠'), []), false)
  assert.equal(isLegalPlay(c('J', '♠'), [c('5', '♥')]), true)

  const emptyState = {
    ...createInitialState(),
    table: [],
    player: [c('J', '♠')],
  }
  const illegal = playCard(emptyState, 'J-♠', 'player')
  assert.equal(illegal.ok, false)

  const nonEmptyState = {
    ...createInitialState(),
    table: [c('9', '♠'), c('4', '♥'), c('K', '♣')],
    player: [c('J', '♠')],
  }
  const validJack = playCard(nonEmptyState, 'J-♠', 'player')
  assert.equal(validJack.ok, true)
  assert.equal(validJack.captures.length, 3)
  assert.equal(validJack.basra, false)
  assert.equal(validJack.state.playerBasras, 0)
  assert.equal(validJack.pointsEarned, 3)
})

test('7♦ eats entire table and counts as Basra (+10 points)', () => {
  const state = {
    ...createInitialState(),
    table: [c('K', '♠'), c('4', '♥'), c('2', '♣')],
    player: [c('7', '♦')],
  }
  const res = playCard(state, '7-♦', 'player')
  assert.equal(res.ok, true)
  assert.equal(res.captures.length, 3)
  assert.equal(res.basra, true)
  assert.equal(res.state.playerBasras, 1)
  assert.equal(res.pointsEarned, BASRA_POINTS)
})

test('Q clearing last Q on table counts as Basra (only J is excluded)', () => {
  const state = {
    ...createInitialState(),
    table: [c('Q', '♥')],
    player: [c('Q', '♠')],
  }
  const res = playCard(state, 'Q-♠', 'player')
  assert.equal(res.basra, true)
  assert.equal(res.pointsEarned, BASRA_POINTS)
})

test('AI chooses strictly legal moves and plays full 52-card match cleanly', () => {
  let state = createInitialState()
  while (true) {
    if (state.player.length === 0 && state.opponent.length === 0) {
      if (state.deck.length > 0) {
        state = dealNextHands(state).state
      } else {
        break
      }
    }
    const isPlayer = state.turn === 'player'
    const hand = isPlayer ? state.player : state.opponent
    const chosen = isPlayer
      ? hand.find((card) => isLegalPlay(card, state.table))
      : chooseAiCard(state)

    if (chosen) {
      const res = playCard(state, chosen.id, state.turn)
      assert.equal(res.ok, true)
      state = res.state
    }
    state = { ...state, turn: isPlayer ? 'opponent' : 'player' }
  }

  const end = finalizeMatch(state, 'deck_empty')
  assert.equal(end.player.captured + end.opponent.captured, 52)
  assert.equal(end.state.deck.length, 0)
  assert.equal(end.state.table.length, 0)
  assert.equal(
    end.player.score,
    calculateScore(end.player.capturePoints, end.player.basras, end.player.mostCardsBonus)
  )
  assert.equal(
    end.opponent.mostCardsBonus + end.player.mostCardsBonus,
    end.player.captured === end.opponent.captured ? 0 : MOST_CARDS_BONUS
  )
})

test('formatClock formats 3-minute timer safely without going negative', () => {
  assert.equal(formatClock(180), '03:00')
  assert.equal(formatClock(59), '00:59')
  assert.equal(formatClock(0), '00:00')
  assert.equal(formatClock(-5), '00:00')
})
