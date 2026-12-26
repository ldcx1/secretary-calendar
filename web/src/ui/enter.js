// In Japanese or Chinese, Enter also takes the word that the person writes. That one is not for the page.
export const isEnter = event => event.key === 'Enter' && !event.nativeEvent.isComposing
