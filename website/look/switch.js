// The button for light and dark, on the first page and in the demo. Both follow the computer until somebody presses it. The
// choice goes along from page to page and ends with the tab. Without this script there is no button, and the first page works.
{
  const SUN =
    'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2.5V5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3L7 7M17 17l1.7 1.7M18.7 5.3L17 7M7 17l-1.7 1.7'
  const MOON = 'M20 14.5A8.5 8.5 0 119.5 4 7 7 0 0020 14.5z'
  const ALWAYS = '(min-width: 0)'
  const NEVER = '(max-width: 0)'

  const button = document.createElement('button')
  const computerIsDark = matchMedia('(prefers-color-scheme: dark)')
  let chosen = null

  const readChoice = () => {
    try {
      chosen = sessionStorage.getItem('look')
    } catch {
      // A browser can refuse to keep anything. Then the choice is only for this page.
    }
  }

  const keepChoice = () => {
    try {
      sessionStorage.setItem('look', chosen)
    } catch {
      // As above
    }
  }

  const paint = () => (document.documentElement.style.colorScheme = chosen ?? '')

  /** A picture, and the bar of the browser, ask the computer in `media`. They do not see the colours of the page. */
  const answerMedia = () => {
    for (const element of document.querySelectorAll('source, meta[name="theme-color"]')) {
      element.dataset.media ??= element.media
      element.media = element.dataset.media.replace(/\(prefers-color-scheme: (\w+)\)/, (question, look) => {
        if (!chosen) return question
        return look === chosen ? ALWAYS : NEVER
      })
    }
  }

  const otherLook = () => ((chosen ?? (computerIsDark.matches ? 'dark' : 'light')) === 'dark' ? 'light' : 'dark')

  const show = () => {
    paint()
    answerMedia()
    button.title = `Switch to ${otherLook()}`
    button.setAttribute('aria-label', button.title)
    button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${otherLook() === 'light' ? SUN : MOON}" /></svg>`
  }

  button.type = 'button'
  button.className = 'look'
  button.addEventListener('click', () => {
    chosen = otherLook()
    keepChoice()
    show()
  })

  readChoice()
  paint() // before the browser draws the page, so nothing flashes
  document.addEventListener('DOMContentLoaded', () => {
    document.querySelector('header').append(button)
    show()
  })
  computerIsDark.addEventListener('change', show)
  // "Back" of the browser brings a page as it was left.
  addEventListener('pageshow', () => {
    readChoice()
    show()
  })
}
