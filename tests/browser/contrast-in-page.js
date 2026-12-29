/**
 * Runs inside the page. It builds one example of each part that has a text or a sign, with the class names of the
 * page, and measures it against each colour that can stand behind it.
 *
 * It returns lines of [name, value, the least value]. A text needs 4.5 and a sign 3 (WCAG 2.2 AA). Two surfaces that
 * must differ need 4 steps in OKLab, where black is 0 and white is 100.
 */
export function measureContrast({ colors, look }) {
  const TEXT = 4.5
  const SIGN = 3
  const STEPS = 4
  const ANY_COLOR = /(?:oklab|oklch|color|rgba?|lab)\([^()]*\)/g

  const root = document.querySelector('.wd')
  root.dataset.look = look
  const stage = root.appendChild(document.createElement('div'))
  const lines = []

  // Colours

  const pixel = Object.assign(document.createElement('canvas'), { width: 1, height: 1 })
  const brush = pixel.getContext('2d', { willReadFrequently: true })

  /** The colour that you see when `color` lies over `under`. Both can be any colour of CSS. */
  const over = (color, under) => {
    for (const layer of [`rgb(${under})`, color]) {
      brush.fillStyle = layer
      brush.fillRect(0, 0, 1, 1)
    }
    return [...brush.getImageData(0, 0, 1, 1).data].slice(0, 3)
  }

  const linear = rgb =>
    rgb.map(value => {
      const part = value / 255
      return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4
    })

  const luminance = rgb => {
    const [red, green, blue] = linear(rgb)
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue
  }

  const contrast = (one, two) => {
    const [dark, light] = [luminance(one), luminance(two)].sort((a, b) => a - b)
    return (light + 0.05) / (dark + 0.05)
  }

  const oklab = rgb => {
    const [red, green, blue] = linear(rgb)
    const cone = (r, g, b) => Math.cbrt(r * red + g * green + b * blue)
    const l = cone(0.4122214708, 0.5363325363, 0.0514459929)
    const m = cone(0.2119034982, 0.6806995451, 0.1073969566)
    const s = cone(0.0883024619, 0.2817188376, 0.6299787005)
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ]
  }

  const distance = (one, two) => {
    const other = oklab(two)
    return 100 * Math.hypot(...oklab(one).map((value, n) => value - other[n]))
  }

  const unique = all => [...new Map(all.map(color => [String(color), color])).values()]

  /** Each colour of the fill of an element, over each colour that can be under it. */
  const fills = (element, under, { withBackgroundColor = false } = {}) => {
    const { backgroundImage, backgroundColor } = getComputedStyle(element)
    const own = backgroundImage.match(ANY_COLOR) ?? []
    if (!own.length || withBackgroundColor) own.push(backgroundColor)
    return unique(under.flatMap(below => own.map(color => over(color, below))))
  }

  const edgeOf = (element, under) =>
    over(getComputedStyle(element).boxShadow.match(ANY_COLOR)?.[0] ?? 'transparent', under)

  // Examples and lines

  const make = html => {
    stage.innerHTML = html
    return stage.firstElementChild
  }

  const report = (name, value, least) => lines.push([`${look}: ${name}`, value, least])

  const read = (name, behind, element, least = TEXT, property = 'color') => {
    const values = behind.map(color => contrast(over(getComputedStyle(element)[property], color), color))
    report(name, Number(Math.min(...values).toFixed(2)), least)
  }

  const differ = (name, one, others) => {
    const values = one.flatMap(color => others.map(other => distance(color, other)))
    report(name, Number(Math.min(...values).toFixed(1)), STEPS)
  }

  /** Measure many texts of one example: [name, selector] on the same colours. */
  const readAll = (example, behind, texts) => {
    for (const [name, selector] of texts) read(name, behind, example.querySelector(selector))
  }

  const variable = name => getComputedStyle(make(`<i style="background: var(${name})"></i>`)).backgroundColor
  const white = [255, 255, 255]
  const paper = over(variable('--paper'), white)
  const page = over(variable('--page'), white)
  const backLight = getComputedStyle(root).backgroundImage.match(ANY_COLOR) ?? []
  const light = [page, ...backLight.map(color => over(color, page))]

  const inWeek = html => `<div class="fcbox"><div class="v-time"><div class="ln">${html}</div></div></div>`
  const inMonth = html => `<div class="fcbox"><div class="v-rows"><div class="ln">${html}</div></div></div>`

  /** The colours of a day with a place of this colour, in the views with hours. */
  const dayOf = {}

  function measureDay(color) {
    const example = make(`
      <div class="fcbox"><div class="v-time">
        <div class="hd pl c-${color}"><button class="dh">
          <span class="dt"><span class="dn">21</span><span class="wn">Mon</span></span>
          <span class="pn c-${color}"><b>Studio</b><i>to</i></span>
        </button></div>
        <div class="ln"><div class="pl c-${color}">
          <span class="bn">from 14:00 Home</span><i style="background: var(--now)"></i>
        </div></div>
      </div></div>`)
    const head = fills(example.querySelector('.hd'), [paper])
    const day = (dayOf[color] = fills(example.querySelector('.ln .pl'), [paper]))
    readAll(example, head, [
      [`${color}: number of the day`, '.dn'],
      [`${color}: name of the day`, '.wn'],
      [`${color}: place in the head`, '.pn b'],
      [`${color}: arrow in the head`, '.pn i'],
    ])
    read(`${color}: place in the day`, unique([...head, ...day]), example.querySelector('.bn'))
    read(`${color}: the line of now`, day, example.querySelector('.ln .pl > i'), SIGN, 'backgroundColor')
  }

  const dayInMonth = color =>
    fills(
      make(`<div class="fcbox"><div class="v-rows"><div class="cl pl c-${color}"></div></div></div>`).querySelector(
        '.pl',
      ),
      [paper],
    )

  function measureBlock({ color, state, kind, month, anyDay }) {
    const block = `
      <div class="ev k-${kind} c-${color} s-${state} ${month ? 'inrow' : ''}"><span class="in">
        <span class="top"><span class="ring ${kind}"></span><span class="tt">Name</span></span>
        <span class="tm">10:00</span>
      </span></div>`
    const example = make(month ? inMonth(block) : inWeek(block))
    const own = example.querySelector('.ev')
    const behind = fills(own, anyDay)
    const name = `${color}: ${state} ${kind}${month ? ' in the month' : ''}`
    readAll(example, behind, [
      [`${name}, title`, '.tt'],
      [`${name}, time`, '.tm'],
    ])
    if (state === 'open' && !month) {
      const [fill] = behind
      differ(`${name}, against its day`, [fill], dayOf[color])
      differ(`${name}, edge against the block`, [edgeOf(own, dayOf[color][0])], [fill])
    }
    const ring = example.querySelector('.ring')
    if (kind !== 'event' && state === 'open') read(`${name}, ring`, behind, ring, SIGN, 'borderTopColor')
    if (kind !== 'event' && state === 'done') read(`${name}, sign in the ring`, fills(ring, behind), ring, SIGN)
  }

  /** A frame lies on the places, and they show through it. */
  function measureFrame({ color, state, anyDay }) {
    const example = make(
      inWeek(`
        <div class="fr k-habit c-${color} ${state === 'ghost' ? 'ghost' : `s-${state}`}"><span class="fh">
          <span class="hh"><span class="up">Task</span>
            <span class="top"><span class="ring habit"></span><span class="tt">Name</span></span>
            <span class="tm">10:00</span></span>
          <span class="tm n">1 of 3 steps</span><span class="st">Step</span>
        </span></div>`),
    )
    const tint = getComputedStyle(example.querySelector('.fr'), '::before').backgroundColor
    const behind = unique(anyDay.map(color => over(tint, color)))
    const name = `${color}: ${state} frame`
    readAll(example, behind, [
      [`${name}, title`, '.tt'],
      [`${name}, time`, '.hh .tm'],
      [`${name}, its task`, '.up'],
      [`${name}, steps`, '.n'],
    ])
    if (state !== 'open') return
    read(`${name}, ring`, behind, example.querySelector('.ring'), SIGN, 'borderTopColor')
    for (const day of dayOf[color]) differ(`${name}, against its day`, [over(tint, day)], [day])
  }

  /** The line of an agent. */
  function measureRun({ color, kind }) {
    const example = make(
      inWeek(`<div class="rn ${kind}"><button class="rb"><svg class="ic"></svg>
        <span class="tx"><b>Name</b> · helper, done</span></button></div>`),
    )
    const button = example.querySelector('.rb')
    const behind = fills(button, dayOf[color])
    const name = `${color}: ${kind || 'ended'} run`
    if (!kind.includes('slim')) {
      readAll(example, behind, [
        [`${name}, title`, 'b'],
        [`${name}, agent`, '.tx'],
      ])
    }
    read(`${name}, sign`, behind, example.querySelector('.ic'), SIGN)
    if (kind === 'plan') return
    for (const day of dayOf[color]) differ(`${name}, against its day`, [fills(button, [day])[0]], [day])
  }

  /** A special day stands at the top of a day, and on a card of its own page. */
  function measureSpecialDay({ color, now, anyDay }) {
    const example = make(`
      <div class="fcbox"><div class="v-time"><div class="cl pl c-${color}"></div>
        <div class="ev k-special all c-${color} ${now}"><span class="in"><span class="top">
          <i class="em"></i><span class="tt">Name</span><span class="age">turns 30</span><span class="left">2 days</span>
        </span></span></div>
      </div></div>`)
    const block = example.querySelector('.ev')
    const behind = fills(block, anyDay)
    const top = fills(example.querySelector('.cl'), [paper])
    const edge = edgeOf(block, top[0])
    const name = `${color}: special day${now && ' that is today'}`
    readAll(example, behind, [
      [`${name}, title`, '.tt'],
      [`${name}, age`, '.age'],
      [`${name}, days`, '.left'],
    ])
    differ(`${name}, against its day`, behind, top)
    differ(`${name}, edge against the block`, [edge], behind)

    const card = make(`
      <ul class="day-cards"><li class="c-${color} ${now}">
        <span class="count"><b>2</b> days</span><small>Friday</small><textarea placeholder="x"></textarea>
      </li></ul>`)
    readAll(card, fills(card.querySelector('li'), [paper]), [
      [`${name}, number on a card`, 'b'],
      [`${name}, word on a card`, '.count'],
      [`${name}, date on a card`, 'small'],
    ])
  }

  /** The mode for places: a bar over some days, the hours of a place, and the place in the hand. */
  function measureStay(color) {
    for (const [state, name] of [
      ['', 'a time at a place'],
      ['chosen', 'the chosen time at a place'],
    ]) {
      const example = make(
        inWeek(`<div class="ev stay all c-${color} ${state}"><span class="tt"><b>Name</b> Mon to Fri</span></div>`),
      )
      const bar = example.querySelector('.stay')
      readAll(example, fills(bar, dayOf[color]), [
        [`${color}: ${name}`, 'b'],
        [`${color}: ${name}, its days`, '.tt'],
      ])
    }
    const hours = make(`
      <div class="fcbox arranging lanes"><div class="v-time"><div class="ln"><div class="pl c-${color}">
        <span class="band"><b>Name</b><small>11:00–19:00</small></span>
      </div></div></div></div>`)
    readAll(hours, fills(hours.querySelector('.pl'), [paper]), [
      [`${color}: the hours at a place, name`, 'b'],
      [`${color}: the hours at a place, time`, 'small'],
    ])
    const held = make(
      `<div class="place-chips"><button aria-pressed="true" class="place chip c-${color}">x</button></div>`,
    )
    const chip = held.querySelector('.place')
    read(`${color}: the place in the hand`, fills(chip, light), chip)
  }

  function measureSmallThings(color) {
    const proposal = make(
      `<div class="fcbox"><div class="ev k-task ghost c-${color}"><span class="tm">10:00</span></div></div>`,
    )
    read(`${color}: a proposal`, fills(proposal.querySelector('.ev'), [paper]), proposal.querySelector('.tm'))
    const place = make(`<button class="place c-${color}">Name</button>`)
    read(`${color}: a choice of place`, fills(place, [paper]), place)
  }

  /** The bars stand on the light of the page. */
  function measureBars() {
    const example = make(`
      <div>
        <h1>1<span>2</span></h1>
        <nav class="tabs"><button>x</button></nav>
        <span class="views"><span class="choice"><button aria-checked="false">x</button></span></span>
        <button class="b soft">x</button><button class="b main">x</button>
        <div class="page"><p class="quiet">x</p></div>
        <button class="nav" aria-current="true">x</button>
      </div>`)
    readAll(example, light, [
      ['title', 'h1'],
      ['quiet text on the page', '.quiet'],
    ])
    read('year in the title (large)', light, example.querySelector('h1 span'), SIGN)
    for (const [name, surface, text] of [
      ['main button', '.main', '.main'],
      ['name of a part', '.tabs', '.tabs button'],
      ['name of a view', '.views', '.views button'],
      ['soft button', '.b.soft', '.b.soft'],
      ['chosen list', '.nav', '.nav'],
    ]) {
      read(name, fills(example.querySelector(surface), light), example.querySelector(text))
    }
  }

  /** The forms and the menus stand on glass over a day. */
  function measureForms(glassOver) {
    const form = make(`
      <div class="pop" style="animation: none">
        <p class="quiet">x</p><button class="link">x</button><input placeholder="x"><button class="chip">x</button>
        <div class="when asking">
          <span class="field"><span>x</span></span><span class="field"><span>x</span></span>
          <button class="chip free">x</button><button class="chip">x</button>
          <p class="info">x</p><p class="info bad">x</p>
        </div>
      </div>`)
    const glass = fills(form, glassOver)
    const when = fills(form.querySelector('.when'), glass)
    const on = (selector, under) => fills(form.querySelector(selector), under)
    read('quiet text in a form', glass, form.querySelector('.quiet'))
    read('link in a form', glass, form.querySelector('.link'))
    read('text in a field', on('input', glass), form.querySelector('input'))
    read('chip', on('.chip', glass), form.querySelector('.chip'))
    read('free hour', on('.free', when), form.querySelector('.free'))
    read('question for the time', when, form.querySelector('.field:nth-child(2) > span'))
    read('text of the time', when, form.querySelector('.info'))
    read('error of the time', when, form.querySelector('.info.bad'))

    const cell = more => `<button role="gridcell" ${more}><span>1</span></button>`
    const month = make(`
      <div class="when"><div class="choose-day">
        <header><b>x <small>x</small></b></header>
        <div class="days-of-month"><div role="row"><span role="columnheader">x</span></div>
          <div role="row">
            ${cell('class="beside"')}${cell('class="today"')}${cell('aria-selected="true"')}${cell('')}
          </div>
        </div>
      </div></div>`)
    const underDays = fills(month.querySelector('.choose-day'), when)
    readAll(month, underDays, [
      ['choose a day: month', 'b'],
      ['choose a day: year', 'b small'],
      ['choose a day: name of a day', '[role=columnheader]'],
      ['choose a day: a day', '[role=gridcell]:last-child > span'],
      ['choose a day: a day of the next month', '.beside > span'],
    ])
    const today = month.querySelector('.today > span')
    const ring = underDays.map(under => contrast(edgeOf(today, under), under))
    report('choose a day: the ring of today', Number(Math.min(...ring).toFixed(2)), SIGN)
    const chosenDay = month.querySelector('[aria-selected] > span')
    read('choose a day: the chosen day', fills(chosenDay, underDays), chosenDay)

    const settings = make(`
      <div class="group"><div class="set">
        <div class="field sent"><span>x</span><span role="status">x</span></div>
        <div class="field sent bad"><span>x</span><span role="status">x</span></div>
      </div><p class="help">x</p></div>`)
    readAll(settings, fills(settings.querySelector('.set'), glass), [
      ['settings: it works', '.sent [role]'],
      ['settings: it does not work', '.bad [role]'],
    ])
    read('settings: help', glass, settings.querySelector('.help'))
  }

  /** The talk with the secretary stands beside the calendar on the page, and over a day on the phone. */
  function measureTalk(glassOver) {
    const example = make(`
      <aside class="side low"><section class="talk">
        <header><div><h2>x</h2><p class="quiet">x</p></div></header>
        <div class="lines">
          <div class="empty"><p class="quiet">x</p><button class="chip">x</button></div>
          <p class="note">x</p><div class="mine">x</div><div class="theirs">x</div><p class="works"><span>x</span></p>
          <div class="offer c-red">
            <b>x</b><ul><li class="c-red"><span>x</span><small>x</small><small class="bad">x</small></li></ul>
            <footer><button class="b main">x</button><button class="b line">x</button><button class="b">x</button></footer>
          </div>
          <div class="trouble"><p>x</p><button class="b line">x</button></div>
        </div>
        <form><textarea placeholder="x"></textarea></form>
      </section></aside>`)
    const on = (selector, under) => fills(example.querySelector(selector), under)
    root.classList.add('phone')
    const sheet = fills(example, glassOver)
    root.classList.remove('phone')
    const talk = unique([...sheet, ...on('.talk', light)])
    const offer = on('.offer', talk)
    const trouble = on('.trouble', talk)
    for (const [name, behind, text] of [
      ['what it is about', talk, 'header .quiet'],
      ['first words', talk, '.empty .quiet'],
      ['a first question', on('.empty .chip', talk), '.empty .chip'],
      ['a note', talk, '.note'],
      ['your words', on('.mine', talk), '.mine'],
      ['its words', on('.theirs', talk), '.theirs'],
      ['what it does', talk, '.works span'],
      ['title of the card', offer, '.offer b'],
      ['time in the card', offer, '.offer small'],
      ['warning in the card', offer, '.offer .bad'],
      ['Accept', on('.offer .main', offer), '.offer .main'],
      ['Refuse', on('.offer .line', offer), '.offer .line'],
      ['Details', on('.offer .b:last-child', offer), '.offer .b:last-child'],
      ['a problem', trouble, '.trouble p'],
      ['Ask again', on('.trouble .b', trouble), '.trouble .b'],
      ['the field', on('textarea', on('form', talk)), 'textarea'],
    ]) {
      read(`talk: ${name}`, behind, example.querySelector(text))
    }
  }

  function measureAgents(glassOver, anyDay) {
    const agenda = make('<div class="agenda"><button class="agents-line">x</button></div>')
    read('the line of the agents in the agenda', unique([...light, paper]), agenda.querySelector('.agents-line'))
    const month = make(
      '<div class="fcbox"><div class="v-rows"><div class="hd"><span class="as"><svg class="ic"></svg></span></div></div></div>',
    )
    read('the sign of the agents in the month', anyDay, month.querySelector('.ic'), SIGN)
    const card = make(`
      <div class="pop" style="animation: none"><div class="card cards"><div class="in">
        <p class="said">x</p><ul class="set"><li><button><b>x</b><small>x</small></button></li></ul>
      </div></div></div>`)
    const glass = fills(card, glassOver)
    read('the result of a card', fills(card.querySelector('.said'), glass), card.querySelector('.said'))
    read('a run in the list', fills(card.querySelector('.set'), glass), card.querySelector('small'))
  }

  /** The page "Numbers": the day line, and the cards in the colour of a list, a habit or a place. */
  function measureNumbers(color) {
    const example = make(`
      <section class="page numbers">
        <div class="closer"><div class="only">
          <button class="chip c-${color}" aria-pressed="true">x</button><button class="chip c-${color}">x</button>
        </div></div>
        <div class="field-of"><i class="where-you c-${color}"></i>
          <div class="lane plan">
            <button class="c-${color} s-open"><span>x</span></button><button class="c-${color} s-done"><span>x</span></button>
          </div>
          <div class="lane real"><button class="c-${color}"></button><i class="tick c-${color}"><b>x</b></i></div>
        </div>
        <article class="find c-${color}" style="animation: none">
          <div class="pic"><div class="draw"><svg><g class="on"><rect></rect><text>x</text><text class="strong">x</text></g></svg></div></div>
          <h4>x</h4><button class="from">x</button>
          <footer><button class="b tint">x</button><small class="asks">x</small></footer>
        </article>
      </section>`)
    const $ = selector => example.querySelector(selector)
    const name = `numbers, ${color}`
    const day = fills($('.where-you'), [paper])
    for (const state of ['open', 'done']) {
      const block = $(`.plan .s-${state}`)
      read(`${name}: name of a block that is ${state}`, fills(block, day), block)
    }
    read(`${name}: sign of a thing that is done`, fills($('.tick'), [paper]), $('.tick'), SIGN)
    read(`${name}: focus on the day line`, day, $('.real button'), SIGN, 'backgroundColor')
    const picture = fills($('.pic'), [paper])
    read(`${name}: word in a chart`, picture, $('text'), TEXT, 'fill')
    read(`${name}: value in a chart`, picture, $('text.strong'), TEXT, 'fill')
    read(`${name}: the column that counts`, picture, $('.on'), SIGN, 'fill')
    read(`${name}: button of a card`, fills($('.tint'), [paper]), $('.tint'))
    for (const [chip, selector] of [
      ['chosen list', '.only .chip'],
      ['other list', '.only .chip + .chip'],
    ]) {
      read(`${name}: ${chip}`, fills($(selector), [paper]), $(selector))
    }
  }

  function measureYourWeek(color) {
    const example = make(`
      <div class="dialog story c-${color}" style="animation: none">
        <header><p>x</p></header>
        <div class="track"><section class="leaf">
          <small class="kicker">x</small><h2>x</h2><p>x</p><p class="wrote"><small>x</small>x</p>
          <ul class="seven"><li class="c-${color}"><b>x</b><i></i><em>x</em></li></ul>
        </section></div>
      </div>`)
    const name = `your week, ${color}`
    const behind = fills(example, [paper], { withBackgroundColor: true }).slice(0, 2)
    readAll(example, behind, [
      [`${name}: title`, 'h2'],
      [`${name}: its name`, '.kicker'],
      [`${name}: text`, '.leaf p'],
      [`${name}: day`, '.seven em'],
    ])
    readAll(example, fills(example.querySelector('.wrote'), behind), [
      [`${name}: your words`, '.wrote'],
      [`${name}: their day`, '.wrote small'],
    ])
  }

  function measureNumbersText() {
    const example = make(`
      <section class="page numbers">
        <p class="eyebrow">x</p><p class="say">x</p>
        <div class="usual"><button><span>x</span><small>x</small></button></div>
        <button class="ready"><small>x</small></button>
        <h3>x<small>x</small></h3>
        <article class="find soon" style="animation: none"><h4>x</h4><p class="quiet">x</p></article>
        <p class="readout">x</p><p class="scale">x</p>
        <div class="hours"><em>x</em></div><div class="split"><small>x</small></div>
        <div class="field-of"><span class="hour"><em>x</em></span></div>
        <article class="find"><button class="from">x</button><footer><small class="asks">x</small></footer></article>
        <details class="rules" open><summary>x</summary><p>x</p></details>
      </section>`)
    const named = selectors => selectors.map(selector => [`numbers: ${selector}`, selector])
    const onPaper = [
      '.eyebrow',
      '.say',
      '.usual span',
      '.usual small',
      '.readout',
      '.scale',
      '.hours em',
      '.split small',
    ]
    readAll(example, [paper], named([...onPaper, '.hour em', '.from', '.asks']))
    readAll(example, light, named(['h3 small', '.rules summary', '.rules p']))
    readAll(example, fills(example.querySelector('.soon'), light), [
      ['numbers: a card that comes later', '.soon h4'],
      ['numbers: how many so far', '.soon .quiet'],
    ])
    read(
      'numbers: your week is ready',
      fills(example.querySelector('.ready'), light),
      example.querySelector('.ready small'),
    )
  }

  colors.forEach(measureDay)
  const anyDay = [paper, ...Object.values(dayOf).flat(), ...colors.flatMap(dayInMonth)]
  const glassOver = unique([...anyDay, page])
  for (const color of colors) {
    for (const state of ['open', 'done', 'skipped']) {
      for (const kind of ['event', 'task', 'habit']) {
        for (const month of [false, true]) measureBlock({ color, state, kind, month, anyDay })
      }
    }
    for (const state of ['open', 'done', 'skipped', 'ghost']) measureFrame({ color, state, anyDay })
    for (const kind of ['', 'live', 'plan', 'slim', 'slim live']) measureRun({ color, kind })
    for (const now of ['', 'now']) measureSpecialDay({ color, now, anyDay })
    measureStay(color)
    measureSmallThings(color)
  }
  measureBars()
  measureForms(glassOver)
  measureTalk(glassOver)
  measureAgents(glassOver, anyDay)
  for (const color of [...colors, 'own']) {
    measureNumbers(color)
    measureYourWeek(color)
  }
  measureNumbersText()
  stage.remove()
  return lines
}
