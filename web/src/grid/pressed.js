export const pressedPart = event => {
  const inside = selector => event.target.closest?.(selector)
  return {
    isRing: !!inside('.ring'),
    stepId: inside('.tick')?.dataset.step,
    isTaskAbove: !!inside('.up'),
    isMany: event.ctrlKey || event.metaKey || event.shiftKey,
  }
}
