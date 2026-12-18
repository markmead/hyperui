// A template page links to its siblings by file name (`2.html`, `2-dark.html`).
// Those links work inside the preview; every other link is a placeholder.
const PAGE_LINK = /^\d+(-dark)?\.html$/

function pageLink(target) {
  const link = target.closest('a')

  return link && PAGE_LINK.test(link.getAttribute('href') ?? '') ? link : null
}

document.addEventListener('DOMContentLoaded', () => {
  document.addEventListener('click', (e) => {
    const link = pageLink(e.target)

    if (link) {
      e.preventDefault()

      // Replace the entry so the preview's pages don't fill the site's history.
      globalThis.location.replace(link.getAttribute('href'))

      return
    }

    if (e.target.closest('a, input[type="file"]')) {
      e.preventDefault()
    }
  })

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && pageLink(e.target)) {
      return
    }

    if (e.key !== 'Tab' && e.key !== 'Escape' && e.target.closest('a, input[type="file"]')) {
      e.preventDefault()
    }
  })

  document.addEventListener('submit', (e) => {
    e.preventDefault()
  })

  globalThis.addEventListener('message', (event) => {
    if (event.source !== globalThis.parent) {
      return
    }

    if (event.origin !== globalThis.location.origin) {
      return
    }

    if (typeof event.data !== 'object' || event.data === null) {
      return
    }

    if (event.data.type !== 'hyperui:preview-direction' || typeof event.data.ltr !== 'boolean') {
      return
    }

    document.documentElement.setAttribute('dir', event.data.ltr ? 'ltr' : 'rtl')
  })
})
