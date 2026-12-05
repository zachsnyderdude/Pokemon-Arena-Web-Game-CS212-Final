/**
 * touch.js — makes the mouse-driven board work the same with fingers (phones / tablets).
 *
 * The game UI is built on mouse input: HTML5 drag & drop (draggable + onDragStart / onDragOver /
 * onDrop), right-click menus (onContextMenu) and hover previews. Mobile browsers support none of these
 * reliably, so this module translates touch input into the SAME events, and no component has to change:
 *
 *   • touch a draggable card and move your finger  → dragstart / dragenter / dragover / drop / dragend
 *     (a see-through copy of the card follows your finger)
 *   • press and hold anything (~0.5 s)             → contextmenu   (the right-click menu)
 *   • tap                                          → click         (the browser does this already)
 *
 * The browser's own long-press behaviour (native drag, "save image" callouts, text selection,
 * Android's context menu) is switched off while a finger is down so it can't fight with ours.
 * `isTouchInput()` tells the UI whether the last input was a finger (e.g. to skip hover previews).
 */

const MOVE_THRESHOLD = 8      // px a finger must move before it counts as a drag (not a tap / hold)
const LONG_PRESS_MS = 500     // hold this long without moving = right click

let lastPointerType = 'mouse'
let installed = false

/** True when the most recent input came from a finger (or pen) rather than a mouse. */
export function isTouchInput() {
  return lastPointerType === 'touch' || lastPointerType === 'pen'
}

/** A DataTransfer for synthetic drag events (real one when the browser can construct it). */
function makeDataTransfer() {
  try { return new DataTransfer() } catch {
    const store = {}
    return {
      dropEffect: 'move', effectAllowed: 'all', files: [], items: [], types: [],
      setData(type, value) { store[type] = String(value); if (!this.types.includes(type)) this.types.push(type) },
      getData(type) { return store[type] ?? '' },
      clearData(type) { if (type) delete store[type]; else Object.keys(store).forEach(k => delete store[k]) },
      setDragImage() {},
    }
  }
}

/** Fire a drag event; returns true when a handler called preventDefault (= "you may drop here"). */
function fireDrag(type, target, dataTransfer, x, y) {
  let event
  const init = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, view: window }
  try {
    event = new DragEvent(type, { ...init, dataTransfer })
  } catch {
    event = new MouseEvent(type, init)
  }
  // Safari can't attach a constructed DataTransfer in the constructor: make sure React sees ours
  if (event.dataTransfer !== dataTransfer) {
    try { Object.defineProperty(event, 'dataTransfer', { value: dataTransfer }) } catch { /* read-only */ }
  }
  target.dispatchEvent(event)
  return event.defaultPrevented
}

/** The see-through copy of the card that follows the finger while dragging. */
function makeGhost(source) {
  const rect = source.getBoundingClientRect()
  const ghost = source.cloneNode(true)
  Object.assign(ghost.style, {
    position: 'fixed', left: '0px', top: '0px', margin: '0', zIndex: '100000',
    width: `${rect.width}px`, height: `${rect.height}px`,
    pointerEvents: 'none', opacity: '0.85', transition: 'none',
    boxShadow: '0 12px 32px rgba(0,0,0,0.6)', borderRadius: getComputedStyle(source).borderRadius,
  })
  ghost.removeAttribute('id')
  ghost.setAttribute('aria-hidden', 'true')
  document.body.appendChild(ghost)
  return { ghost, dx: rect.width / 2, dy: rect.height / 2 }
}

export function installTouchSupport() {
  if (installed || typeof window === 'undefined') return
  installed = true

  // Remember what kind of pointer was used last (capture: before any component sees the event)
  window.addEventListener('pointerdown', (e) => { lastPointerType = e.pointerType || 'mouse' }, true)

  let touch = null   // { id, x0, y0, x, y, source, target, timer, longPressed, drag }

  const clearTimer = () => { if (touch && touch.timer) { clearTimeout(touch.timer); touch.timer = null } }

  const endDrag = (dropped) => {
    const d = touch.drag
    if (dropped && d.over && d.canDrop) fireDrag('drop', d.over, d.dt, touch.x, touch.y)
    else if (d.over) fireDrag('dragleave', d.over, d.dt, touch.x, touch.y)
    fireDrag('dragend', touch.source, d.dt, touch.x, touch.y)
    d.ghost.remove()
  }

  document.addEventListener('touchstart', (e) => {
    lastPointerType = 'touch'
    if (e.touches.length !== 1) {             // a second finger (pinch zoom): cancel whatever we were doing
      if (touch && touch.drag) endDrag(false)
      clearTimer()
      touch = null
      return
    }
    const t = e.touches[0]
    const target = e.target instanceof Element ? e.target : e.target.parentElement
    if (!target) return
    const source = target.closest('[draggable="true"]')
    touch = { id: t.identifier, x0: t.clientX, y0: t.clientY, x: t.clientX, y: t.clientY, source, target, timer: null, longPressed: false, drag: null }

    // Press and hold = right click
    touch.timer = setTimeout(() => {
      if (!touch || touch.drag) return
      touch.timer = null
      touch.longPressed = true
      touch.target.dispatchEvent(new MouseEvent('contextmenu', {
        bubbles: true, cancelable: true, composed: true, view: window,
        clientX: touch.x, clientY: touch.y, button: 2, buttons: 2,
      }))
      if (navigator.vibrate) navigator.vibrate(15)
    }, LONG_PRESS_MS)
  }, { passive: true })

  document.addEventListener('touchmove', (e) => {
    if (!touch) return
    const t = [...e.changedTouches].find(c => c.identifier === touch.id)
    if (!t) return
    touch.x = t.clientX
    touch.y = t.clientY
    const moved = Math.hypot(touch.x - touch.x0, touch.y - touch.y0) > MOVE_THRESHOLD

    if (!touch.drag) {
      if (!moved) return
      clearTimer()                              // moving = not a long press
      if (!touch.source || touch.longPressed) return   // not a draggable card: let the page scroll
      const dt = makeDataTransfer()
      if (fireDrag('dragstart', touch.source, dt, touch.x0, touch.y0)) {   // a handler refused the drag
        touch.source = null
        return
      }
      touch.drag = { dt, over: null, canDrop: false, ...makeGhost(touch.source) }
    }

    e.preventDefault()                          // dragging: don't scroll the page
    const d = touch.drag
    d.ghost.style.transform = `translate(${touch.x - d.dx}px, ${touch.y - d.dy}px) scale(1.05)`
    const over = document.elementFromPoint(touch.x, touch.y)
    if (over !== d.over) {
      if (d.over) fireDrag('dragleave', d.over, d.dt, touch.x, touch.y)
      if (over) fireDrag('dragenter', over, d.dt, touch.x, touch.y)
      d.over = over
    }
    d.canDrop = over ? fireDrag('dragover', over, d.dt, touch.x, touch.y) : false
  }, { passive: false })

  const finish = (dropped) => (e) => {
    if (!touch) return
    if (![...e.changedTouches].some(c => c.identifier === touch.id)) return
    clearTimer()
    const handled = !!touch.drag || touch.longPressed
    if (touch.drag) endDrag(dropped)
    touch = null
    // after a drag or a long press, don't let the browser turn this touch into a click as well
    if (handled && e.cancelable) e.preventDefault()
  }
  document.addEventListener('touchend', finish(true), { passive: false })
  document.addEventListener('touchcancel', finish(false), { passive: false })

  // The browser's own touch drag / long-press menu would fight with ours: block the real (trusted)
  // ones while the last input was a finger. Our synthetic events (isTrusted = false) pass through.
  const blockNative = (e) => {
    if (e.isTrusted && isTouchInput()) { e.preventDefault(); e.stopPropagation() }
  }
  window.addEventListener('dragstart', blockNative, true)
  window.addEventListener('contextmenu', blockNative, true)
}
