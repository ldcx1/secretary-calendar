import { Draggable } from 'fullcalendar/interaction'
import { useEffect } from 'react'
import { useApp } from '../app/context.js'
import { usualLength } from '../time.js'

export const useDragSource = panel => {
  const { settings } = useApp().start
  useEffect(() => {
    if (!panel.current) {
      return undefined
    }
    const source = new Draggable(panel.current, {
      itemSelector: '[data-pull]',
      appendTo: panel.current.closest('.wd'),
      minDistance: 5,
      longPressDelay: 350,
      eventData: node => {
        const thing = JSON.parse(node.dataset.pull)
        return {
          title: thing.title,
          duration: { minutes: thing.minutes || usualLength(settings, thing.list_id) },
          create: true,
          extendedProps: { block: thing },
        }
      },
    })
    return () => source.destroy()
  }, [settings.length, settings.lengths])
}
