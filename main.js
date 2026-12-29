import './style.css'

const app = document.querySelector('#app')
const routes = ['home', 'how-to-play', 'results', 'settings']
const pageNames = {
  home: 'الرئيسية',
  'how-to-play': 'طريقة اللعب',
  results: 'النتائج',
  settings: 'الإعدادات',
}
const results = [
  { opponent: 'المعلم حسن (طاولة سريعة)', basras: 3, score: '64 - 49', result: 'win' },
  { opponent: 'طارق الشافعي (شراكة)', basras: 5, score: '108 - 82', result: 'win' },
  { opponent: 'أبو المجد (تحدي المعلمين)', basras: 1, score: '132 - 151', result: 'loss' },
  { opponent: 'رامي الإسكندراني', basras: 4, score: '71 - 38', result: 'win' },
]
const state = {
  theme: localStorage.getItem('basra_theme') || 'dark',
  filter: 'all',
  target: Number(localStorage.getItem('basra_target')) || 61,
  basraRule: localStorage.getItem('basra_rule') !== 'false',
  sound: localStorage.getItem('basra_sound') !== 'false',
  round: createRound(),
}

function currentRoute() {
  const route = location.hash.slice(2)
  return routes.includes(route) ? route : 'home'
}

function createDeck() {
  const suits = ['♠', '♥', '♦', '♣']
  const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']
  return suits.flatMap((suit) => ranks.map((rank) => ({
    id: `${rank}-${suit}-${Math.random().toString(36).slice(2, 7)}`,
    rank,
    suit,
  }))).sort(() => Math.random() - 0.5)
}

function draw(deck, count) {
  return deck.splice(0, count)
}

function createRound() {
  const deck = createDeck()
  return {
    deck,
    hand: draw(deck, 4),
    opponentHand: draw(deck, 4),
    table: draw(deck, 4),
    score: 0,
    captured: 0,
    basras: 0,
    message: 'دورك الآن، اختر ورقة من يدك.',
  }
}

function valueOf(rank) {
  if (rank === 'A') return 1
  if (rank === 'J' || rank === 'Q' || rank === 'K') return 10
  return Number(rank)
}

function findCapture(card, table) {
  if (card.rank === 'J') return [...table]
  const sameRank = table.find((item) => item.rank === card.rank)
  if (sameRank) return [sameRank]
  const target = valueOf(card.rank)
  for (let mask = 1; mask < (1 << table.length); mask += 1) {
    const subset = table.filter((_, index) => mask & (1 << index))
    if (subset.length > 1 && subset.reduce((sum, item) => sum + valueOf(item.rank), 0) === target) return subset
  }
  return []
}

function cardMarkup(card, options = {}) {
  if (options.back) return '<span class="card-back" aria-hidden="true"></span>'
  if (!card) return '<span class="playing-card is-empty" aria-hidden="true"></span>'
  const red = card.suit === '♥' || card.suit === '♦'
  const classes = `playing-card${red ? ' is-red' : ''}${options.selected ? ' is-selected' : ''}`
  if (options.playable) {
    return `<button type="button" class="${classes}" data-action="play-card" data-card-id="${card.id}" aria-label="العب ${card.rank} ${card.suit}"><span>${card.rank}</span><b>${card.suit}</b></button>`
  }
  return `<span class="${classes}" aria-label="${card.rank} ${card.suit}"><span>${card.rank}</span><b>${card.suit}</b></span>`
}

function header(route) {
  return `<header class="topbar">
    <a class="brand" href="#/home" aria-label="البصرة - الرئيسية"><span class="brand-mark">♠</span><span class="brand-copy"><strong>البصرة</strong><small>اللعبة المصرية الأصيلة</small></span></a>
    <nav class="main-nav" aria-label="التنقل الرئيسي">
      ${routes.map((item) => `<a href="#/${item}" class="nav-link${route === item ? ' is-active' : ''}" ${route === item ? 'aria-current="page"' : ''}>${pageNames[item]}</a>`).join('')}
    </nav>
    <button class="theme-toggle" type="button" data-action="theme" aria-label="تبديل المظهر"><span>${state.theme === 'dark' ? '☾' : '☀'}</span><small>${state.theme === 'dark' ? 'ليلي' : 'نهاري'}</small></button>
  </header>`
}

function footer() {
  return '<footer class="site-footer"><span>البصرة · لعبة الورق المصرية التقليدية</span><a href="#/how-to-play">العب بتركيز واستمتع بالتراث</a></footer>'
}

function homePage() {
  const round = state.round
  return `<main class="page home-page">
    <section class="home-intro">
      <div class="intro-copy"><span class="eyebrow"><i></i> طاولة البصرة المصرية</span><h1>اللّمّة الحلوة<br><em>تبدأ من هنا</em></h1><p>وزّع الورق، خطّط لخطوتك، وخد البصرة في وقتها. تجربة عربية بسيطة بروح الطاولة الأصيلة.</p>
        <div class="intro-actions"><button class="button button-primary" type="button" data-action="new-round"><span>♧</span> جولة جديدة</button><a class="button button-quiet" href="#/how-to-play">اعرف طريقة اللعب <span>←</span></a></div>
      </div>
      <aside class="scoreboard" aria-label="ملخص الجولة"><div><small>نقاطك</small><strong>${round.score}</strong></div><div><small>الأوراق الملمومة</small><strong>${round.captured}</strong></div><div><small>البصرات</small><strong class="accent-text">${round.basras}</strong></div></aside>
    </section>
    <section class="table-section">
      <div class="section-heading"><div><span class="eyebrow">جولة تجريبية</span><h2>طاولة اللعب</h2></div><span class="round-status" role="status">${round.message}</span></div>
      <div class="game-table">
        <div class="opponent-row"><div class="player-label"><span class="avatar">م</span><span><b>المعلم حسن</b><small>الخصم</small></span></div><div class="opponent-cards">${round.opponentHand.map(() => cardMarkup(null, { back: true })).join('')}</div></div>
        <div class="table-cards" aria-label="أوراق الطاولة">${round.table.length ? round.table.map((card) => cardMarkup(card)).join('') : '<span class="empty-table">الطاولة فاضية</span>'}</div>
        <div class="hand-row"><div class="player-label"><span class="avatar avatar-you">أ</span><span><b>أنت</b><small>اختار ورقتك</small></span></div><div class="player-hand">${round.hand.length ? round.hand.map((card) => cardMarkup(card, { playable: true })).join('') : '<span class="empty-table">خلصت أوراقك</span>'}</div></div>
        <div class="table-bottom"><span>الورق المتبقي <b>${round.deck.length}</b></span><button class="text-button" type="button" data-action="deal-cards" ${round.hand.length || !round.deck.length ? 'disabled' : ''}>وزّع ٤ ورقات إضافية ←</button></div>
      </div>
    </section>
    <section class="quick-links"><a href="#/how-to-play"><span class="quick-icon">♢</span><span><b>قواعد اللعب</b><small>اللمّ، البصرة، والورق الخاص</small></span><span class="quick-arrow">←</span></a><a href="#/results"><span class="quick-icon">↗</span><span><b>سجل النتائج</b><small>تابع إحصائيات طاولاتك</small></span><span class="quick-arrow">←</span></a></section>
  </main>`
}

function howToPlayPage() {
  return `<main class="page content-page">
    <section class="page-heading"><span class="eyebrow">قواعد الطاولة</span><h1>دليل وقواعد البصرة المصرية</h1><p>تُلعب البصرة بـ ٥٢ ورقة لعب. الهدف هو جمع أكبر عدد من الأوراق واقتناص البصرات للوصول إلى نقطة الفوز قبل الخصم.</p></section>
    <section class="rule-grid"><article class="rule-card"><span class="rule-number">01</span><div class="rule-icon">♧</div><h2>التوزيع الأولي</h2><p>يوزّع الموزّع ٤ أوراق لكل لاعب، ويكشف ٤ أوراق على الطاولة. عند نفاد أوراق اليد، يوزّع ٤ أوراق جديدة حتى تنتهي الكوتشينة.</p></article><article class="rule-card"><span class="rule-number">02</span><div class="rule-icon">＋</div><h2>اللّم والمجموع</h2><p>يمكنك لمّ ورقة مطابقة في الرقم، أو لمّ أوراق يساوي مجموعها قيمة ورقتك. مثلًا، ورقة ٩ تلمّ ٥ و٤. الصور تلمّ مثيلاتها فقط.</p></article><article class="rule-card"><span class="rule-number">03</span><div class="rule-icon">✦</div><h2>تحقيق البصرة</h2><p>إذا لممت آخر أوراق الطاولة بورقة مطابقة وتركت الأرض فارغة، تُحتسب لك بصرة بـ ١٠ نقاط. الولد لا يحقق بصرة.</p></article></section>
    <section class="special-section"><div class="section-heading"><div><span class="eyebrow">ورق له حكاية</span><h2>الأوراق الخاصة في البصرة</h2></div></div><div class="special-grid"><article class="special-card"><span class="big-card">J<small>♠</small><b>♠</b></span><div><h3>الولد <span>(J)</span></h3><p>يلمّ كل الأوراق الموجودة على الطاولة فور نزوله. إذا نزل على طاولة فارغة، لا يُحتسب بصرة ويبقى على الأرض.</p></div></article><article class="special-card gold-card"><span class="big-card red-card">7<small>♦</small><b>♦</b></span><div><h3>السبعة الكوم <span>(٧ ♦)</span></h3><p>تلمّ الطاولة، وإذا كانت عليها ورقة واحدة قيمتها ٧ أو أقل، تتحول اللمّة إلى بصرة فورية.</p></div></article></div></section>
    <section class="points-section"><div class="section-heading"><div><span class="eyebrow">الحساب</span><h2>جدول حساب النقاط</h2></div></div><div class="table-scroll"><table><thead><tr><th>العنصر</th><th>الشرط</th><th>النقاط</th></tr></thead><tbody><tr><th>أكثر ورق (الكوم)</th><td>اللاعب صاحب أكبر عدد من الأوراق الملمومة (٢٧ ورقة فأكثر)</td><td class="accent-text">٣+</td></tr><tr><th>البصرة</th><td>تفريغ الطاولة تمامًا بورقة مطابقة</td><td class="accent-text">١٠+</td></tr><tr><th>الأوراق المتبقية</th><td>تُضاف أوراق الطاولة لآخر لاعب قام باللّم</td><td>تُحسب للّاعب</td></tr></tbody></table></div></section>
  </main>`
}

function resultsPage() {
  const filtered = state.filter === 'all' ? results : results.filter((item) => item.result === state.filter)
  return `<main class="page content-page results-page">
    <section class="results-heading"><div class="page-heading"><span class="eyebrow">أرقام الطاولة</span><h1>النتائج وسجل الطاولات</h1><p>إحصائيات أدائك، عدد البصرات المحققة، وترتيب اللاعبين.</p></div><div class="filter-group" role="group" aria-label="تصفية النتائج">${[['all', 'الكل'], ['win', 'الفوز'], ['loss', 'الخسارة']].map(([value, label]) => `<button type="button" class="filter-button${state.filter === value ? ' is-selected' : ''}" data-action="filter" data-filter="${value}" aria-pressed="${state.filter === value}">${label}</button>`).join('')}</div></section>
    <section class="stats-grid"><article class="stat-card"><small>إجمالي المباريات</small><strong>٤٨</strong></article><article class="stat-card"><small>نسبة الفوز</small><strong class="green-text">٦٨٫٧٪</strong></article><article class="stat-card"><small>إجمالي البصرات</small><strong class="accent-text">١١٤</strong></article><article class="stat-card"><small>أعلى رصيد بجولة</small><strong>١٥٤</strong></article></section>
    <section class="results-layout"><div class="matches-section"><div class="section-heading"><h2>سجل المباريات الأخيرة</h2><span class="subtle">${filtered.length} مباريات</span></div><div class="table-scroll"><table class="matches-table"><thead><tr><th>المنافس</th><th>البصرات</th><th>النتيجة</th><th>الحالة</th></tr></thead><tbody>${filtered.map((item) => `<tr><td>${item.opponent}</td><td class="accent-text">${item.basras}</td><td dir="ltr">${item.score}</td><td><span class="result-badge ${item.result}">${item.result === 'win' ? 'فوز' : 'خسارة'}</span></td></tr>`).join('') || '<tr><td class="empty-row" colspan="4">لا توجد نتائج في هذا التصنيف بعد.</td></tr>'}</tbody></table></div></div>
    <div class="leaders-section"><div class="section-heading"><h2>ترتيب المتصدرين</h2></div><ol class="leader-list"><li><span class="rank">١</span><span class="leader-name"><b>كريم المنصوري</b><small>٦٢ مباراة مسجلة</small></span><strong class="accent-text">٢٬٤٨٠</strong></li><li><span class="rank">٢</span><span class="leader-name"><b>سلمي القاهرة</b><small>٥٤ مباراة مسجلة</small></span><strong>٢٬١٩٥</strong></li><li><span class="rank">٣</span><span class="leader-name"><b>أنت (طاولة القهوة)</b><small>٤٨ مباراة مسجلة</small></span><strong>١٬٩٤٠</strong></li></ol></div></section>
  </main>`
}

function settingsPage() {
  return `<main class="page content-page settings-page">
    <section class="page-heading"><span class="eyebrow">على مزاجك</span><h1>إعدادات الطاولة والتجربة</h1><p>خصّص قواعد البصرة، مظهر الطاولة، ومستوى التحدي بما يناسب أسلوبك.</p></section>
    <section class="settings-section"><div class="section-heading"><h2>المظهر العام</h2></div><div class="appearance-options"><button type="button" class="appearance-option${state.theme === 'dark' ? ' is-selected' : ''}" data-action="set-theme" data-theme="dark" aria-pressed="${state.theme === 'dark'}"><span class="appearance-symbol">☾</span><span><b>الوضع الليلي الفاخر</b><small>خلفية داكنة مع لمسات ذهبية</small></span><i></i></button><button type="button" class="appearance-option${state.theme === 'light' ? ' is-selected' : ''}" data-action="set-theme" data-theme="light" aria-pressed="${state.theme === 'light'}"><span class="appearance-symbol">☼</span><span><b>الوضع النهاري الهادئ</b><small>خلفية فاتحة مع طاولة خضراء ناعمة</small></span><i></i></button></div></section>
    <section class="settings-section"><div class="section-heading"><h2>قواعد اللعب والتحدي</h2></div><div class="settings-panel"><div class="target-setting"><div><b>نقاط الفوز بالمباراة</b><small>حدد الحد النهائي للنقاط لإعلان الفائز بالطاولة.</small></div><div class="target-options" role="group" aria-label="نقاط الفوز">${[61, 101, 151].map((target) => `<button type="button" class="target-button${state.target === target ? ' is-selected' : ''}" data-action="target" data-target="${target}" aria-pressed="${state.target === target}">${target}</button>`).join('')}</div></div><div class="setting-row"><div><b>احتساب السبعة الكوم كبصرة</b><small>تُحتسب ٧ ♦ كبصرة عند لمّ ورقة واحدة قيمتها ٧ أو أقل.</small></div><button type="button" class="switch${state.basraRule ? ' is-on' : ''}" role="switch" aria-checked="${state.basraRule}" aria-label="احتساب السبعة الكوم كبصرة" data-action="switch" data-setting="basraRule"><i></i></button></div><div class="setting-row"><div><b>مؤثرات صوت الورق</b><small>تشغيل صوت توزيع الكروت ولمّ الطاولة.</small></div><button type="button" class="switch${state.sound ? ' is-on' : ''}" role="switch" aria-checked="${state.sound}" aria-label="مؤثرات صوت الورق" data-action="switch" data-setting="sound"><i></i></button></div></div></section>
    <div class="save-row"><span class="save-feedback" role="status" aria-live="polite"></span><button type="button" class="button button-primary" data-action="save-settings">حفظ الإعدادات</button></div>
  </main>`
}

function render() {
  document.documentElement.dataset.theme = state.theme
  const route = currentRoute()
  const page = {
    home: homePage,
    'how-to-play': howToPlayPage,
    results: resultsPage,
    settings: settingsPage,
  }[route]
  app.innerHTML = `${header(route)}${page()}${footer()}`
  document.title = `${pageNames[route]} | البصرة`
}

function playCard(cardId) {
  const round = state.round
  const index = round.hand.findIndex((card) => card.id === cardId)
  if (index < 0) return
  const [card] = round.hand.splice(index, 1)
  const captured = findCapture(card, round.table)
  if (captured.length) {
    round.table = round.table.filter((item) => !captured.some((caught) => caught.id === item.id))
    round.captured += captured.length + 1
    round.score += captured.length + 1
    const madeBasra = round.table.length === 0 && card.rank !== 'J'
    if (madeBasra) {
      round.basras += 1
      round.score += 10
    }
    round.message = madeBasra ? 'بصرة! الطاولة بقت لك، +١٠ نقاط.' : `لمّيت ${captured.length} ورقة. كمّل دورك.`
  } else {
    round.table.push(card)
    round.message = 'نزلت الورقة على الطاولة. اختار خطوتك الجاية.'
  }
  if (!round.hand.length && round.deck.length) round.message = 'خلصت ورقك. وزّع ٤ ورقات جديدة عشان تكمّل.'
  render()
}

app.addEventListener('click', (event) => {
  const control = event.target.closest('[data-action]')
  if (!control) return
  const { action } = control.dataset
  if (action === 'theme') {
    state.theme = state.theme === 'dark' ? 'light' : 'dark'
    localStorage.setItem('basra_theme', state.theme)
    render()
  }
  if (action === 'set-theme') {
    state.theme = control.dataset.theme
    localStorage.setItem('basra_theme', state.theme)
    render()
  }
  if (action === 'new-round') {
    state.round = createRound()
    render()
  }
  if (action === 'play-card') playCard(control.dataset.cardId)
  if (action === 'deal-cards') {
    state.round.hand = draw(state.round.deck, 4)
    state.round.opponentHand = draw(state.round.deck, 4)
    state.round.message = state.round.hand.length ? 'اتوزّع ورق جديد. دورك الآن.' : 'انتهت الجولة. ابدأ جولة جديدة.'
    render()
  }
  if (action === 'filter') {
    state.filter = control.dataset.filter
    render()
  }
  if (action === 'target') {
    state.target = Number(control.dataset.target)
    render()
  }
  if (action === 'switch') {
    state[control.dataset.setting] = !state[control.dataset.setting]
    render()
  }
  if (action === 'save-settings') {
    localStorage.setItem('basra_target', String(state.target))
    localStorage.setItem('basra_rule', String(state.basraRule))
    localStorage.setItem('basra_sound', String(state.sound))
    const feedback = app.querySelector('.save-feedback')
    if (feedback) feedback.textContent = 'اتحفظت إعداداتك.'
  }
})

window.addEventListener('hashchange', render)
render()