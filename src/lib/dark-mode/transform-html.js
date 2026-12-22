import { transformClass } from './transform-class.js'

/**
 * Add a dark pair to every class in an HTML string's `class` attributes.
 *
 * @param {string} htmlContent
 * @param {import('./config.js').DarkModeConfig} configData
 * @returns {string}
 */
export function transformHtmlString(htmlContent, configData) {
  return htmlContent.replace(/class="([^"]*)"/g, (_, classAttribute) => {
    const transformedValue = transformClassAttribute(classAttribute, configData)

    return `class="${transformedValue}"`
  })
}

/**
 * @param {string} classAttribute
 * @param {import('./config.js').DarkModeConfig} configData
 * @returns {string}
 */
function transformClassAttribute(classAttribute, configData) {
  return classAttribute
    .split(/\s+/)
    .filter(Boolean)
    .map((className) => {
      if (className.includes('dark:')) {
        return className
      }

      return transformClass(className, configData)
    })
    .join(' ')
}
