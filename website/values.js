// The words in the pages that depend on links.js. A page writes {{name}}, and "<!-- if name -->" before a part that
// needs the value, up to "<!-- end -->".
const withSlash = text => (text && !text.endsWith('/') ? `${text}/` : text)

const onGitHubPages = repository => {
  const [account, name] = repository.split('/')
  const folder = name === `${account}.github.io` ? '' : `${name}/`
  return `https://${account}.github.io/${folder}`
}

/** `published`: the address that GitHub Pages gives. An address in links.js wins. */
export const valuesOf = ({ repository, coffee, address }, published = '') => {
  const code = repository && `https://github.com/${repository}`
  const site = withSlash(address || published || (repository && onGitHubPages(repository)))
  return {
    code,
    source: code || '&lt;address of the code&gt;',
    coffee: coffee && `https://buymeacoffee.com/${coffee}`,
    site,
    base: site && new URL(site).pathname,
  }
}

export const fill = (text, values) =>
  text
    .replace(/<!-- if (\w+) -->\n?([^]*?)<!-- end -->\n?/g, (_, name, part) => (values[name] ? part : ''))
    .replace(/{{(\w+)}}/g, (_, name) => {
      if (values[name] === undefined) {
        throw new Error(`A page uses {{${name}}}, and nothing gives it a value`)
      }
      return values[name]
    })
