/**
 * battleChoreography.js
 *
 * The motions of the battle scene, built with the Web Animations API (no rules, no React).
 *
 *   playMove({ choreo, opts, colour, scene })     the sprite and effects of one move
 *   playHit / playFaint / playWin / floatText     reactions to the result
 *
 * `scene` = { root, fx, actor, target }:
 *   root    the scene element (shaken on big hits)     fx      layer that holds the temporary effect elements
 *   actor / target  { mid, img }  mid is moved around, img is the sprite picture (its position gives the body centre)
 * Every function resolves when its animation is over, and never throws if the scene was removed meanwhile.
 */
const done = (a) => a.finished.catch(() => {})
const run = (el, keyframes, options) => (el ? done(el.animate(keyframes, { fill: 'forwards', ...options })) : Promise.resolve())
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** Centre of a sprite relative to the scene, in px */
function centre(scene, who) {
  const s = scene.root.getBoundingClientRect()
  const b = who.img.getBoundingClientRect()
  return { x: b.left - s.left + b.width / 2, y: b.top - s.top + b.height / 2, w: b.width, h: b.height, sw: s.width, sh: s.height }
}

function spawn(fx, css, text) {
  const el = document.createElement('div')
  Object.assign(el.style, { position: 'absolute', pointerEvents: 'none', left: '0', top: '0', willChange: 'transform, opacity', ...css })
  if (text) el.textContent = text
  fx.appendChild(el)
  return el
}
const drop = (...els) => els.forEach((e) => e && e.remove())

/* A burst where a hit lands */
async function impact(fx, p, colour, size) {
  const ring = spawn(fx, {
    width: `${size}px`, height: `${size}px`, borderRadius: '50%', border: `3px solid ${colour}`,
    background: 'radial-gradient(circle, #fff 0%, rgba(255,255,255,0.6) 35%, rgba(255,255,255,0) 70%)',
    transform: `translate(${p.x - size / 2}px, ${p.y - size / 2}px) scale(0.2)`,
  })
  await run(ring, [
    { transform: `translate(${p.x - size / 2}px, ${p.y - size / 2}px) scale(0.2)`, opacity: 1 },
    { transform: `translate(${p.x - size / 2}px, ${p.y - size / 2}px) scale(1.5)`, opacity: 0 },
  ], { duration: 320, easing: 'ease-out' })
  drop(ring)
}

function shakeScene(root) {
  return run(root, [
    { transform: 'translate(0,0)' }, { transform: 'translate(-4px,2px)' }, { transform: 'translate(4px,-2px)' },
    { transform: 'translate(-3px,-1px)' }, { transform: 'translate(0,0)' },
  ], { duration: 320 })
}

/** One flying thing (orb, flame, star, slime, ring, bolt) from a to b */
function shapeStyle(shape, colour, size) {
  const base = { width: `${size}px`, height: `${size}px` }
  switch (shape) {
    case 'ring': return { ...base, borderRadius: '50%', border: `${Math.max(3, size / 6)}px solid ${colour}`, boxShadow: `0 0 8px ${colour}` }
    case 'star': return { ...base, background: colour, clipPath: 'polygon(50% 0, 62% 36%, 100% 38%, 70% 60%, 80% 100%, 50% 76%, 20% 100%, 30% 60%, 0 38%, 38% 36%)', filter: `drop-shadow(0 0 4px ${colour})` }
    case 'flame': return { ...base, borderRadius: '50% 50% 50% 50% / 65% 65% 35% 35%', background: `radial-gradient(circle at 50% 70%, #fff3b0, ${colour} 55%, #d62d00)`, boxShadow: `0 0 12px ${colour}` }
    case 'slime': return { ...base, borderRadius: '50%', background: `radial-gradient(circle at 35% 35%, #e9b3ff, ${colour} 60%, #4a1a6b)`, boxShadow: `0 0 8px ${colour}` }
    case 'bolt': return { ...base, background: colour, clipPath: 'polygon(55% 0, 15% 55%, 45% 55%, 30% 100%, 85% 40%, 55% 40%)', filter: `drop-shadow(0 0 5px ${colour})` }
    default: return { ...base, borderRadius: '50%', background: `radial-gradient(circle at 35% 35%, #fff, ${colour} 55%, rgba(0,0,0,0.35))`, boxShadow: `0 0 14px ${colour}` }
  }
}

async function fire(scene, a, b, colour, o, size) {
  const count = o.count || 1
  const shape = o.shape || 'orb'
  const t = o.speed || 1
  const jobs = []
  for (let i = 0; i < count; i++) {
    const wob = (i - (count - 1) / 2) * size * 0.35
    const px = shape === 'bolt' ? size * 2.2 : size
    const el = spawn(scene.fx, { ...shapeStyle(shape, colour, px), opacity: 0 })
    const from = `translate(${a.x - px / 2}px, ${a.y - px / 2 + wob}px)`
    const to = `translate(${b.x - px / 2}px, ${b.y - px / 2 + wob * 0.3}px)`
    jobs.push(sleep(i * 70 * t).then(() => run(el, [
      { transform: `${from} scale(0.3)`, opacity: 1 },
      { transform: `${to} scale(${o.big ? 1.5 : 1}) rotate(${shape === 'ring' || shape === 'star' ? 180 : 0}deg)`, opacity: 1 },
    ], { duration: 420 * t, easing: 'ease-in' })).then(() => drop(el)))
  }
  await Promise.all(jobs)
}

const CHOREOS = {
  /* rush at the target, hit, return */
  async lunge({ scene, a, b, colour, o }) {
    const t = o.speed || 1
    const dx = b.x - a.x, dy = b.y - a.y
    await run(scene.actor.mid, [{ transform: 'translate(0,0)' }, { transform: `translate(${-dx * 0.08}px, ${-dy * 0.08}px)` }], { duration: 120 * t })
    await run(scene.actor.mid, [{ transform: `translate(${-dx * 0.08}px, ${-dy * 0.08}px)` }, { transform: `translate(${dx * 0.8}px, ${dy * 0.8}px)` }], { duration: 170 * t, easing: 'ease-in' })
    if (o.shake) shakeScene(scene.root)
    impact(scene.fx, b, colour, a.w * 0.9)
    await run(scene.actor.mid, [{ transform: `translate(${dx * 0.8}px, ${dy * 0.8}px)` }, { transform: 'translate(0,0)' }], { duration: 300 * t, easing: 'ease-out' })
  },

  /* step in, claw / tail / jaw arcs over the target */
  async slash({ scene, a, b, colour, o }) {
    const t = o.speed || 1
    const dx = b.x - a.x, dy = b.y - a.y
    await run(scene.actor.mid, [{ transform: 'translate(0,0)' }, { transform: `translate(${dx * 0.45}px, ${dy * 0.45}px)` }], { duration: 200 * t, easing: 'ease-in' })
    const len = a.w * 1.1
    const marks = [0, 1, 2].map((i) => spawn(scene.fx, {
      width: `${len}px`, height: '4px', borderRadius: '2px', background: `linear-gradient(90deg, rgba(255,255,255,0), #fff, ${colour})`,
      transform: `translate(${b.x - len / 2 + (i - 1) * 7}px, ${b.y - 4 + (i - 1) * 9}px) rotate(-38deg) scaleX(0)`, transformOrigin: '0 50%',
    }))
    await Promise.all(marks.map((m, i) => sleep(i * 60).then(() => run(m, [
      { transform: m.style.transform, opacity: 1 },
      { transform: m.style.transform.replace('scaleX(0)', 'scaleX(1)'), opacity: 1, offset: 0.5 },
      { transform: m.style.transform.replace('scaleX(0)', 'scaleX(1)'), opacity: 0 },
    ], { duration: 320 })).then(() => drop(m))))
    if (o.shake) shakeScene(scene.root)
    await run(scene.actor.mid, [{ transform: `translate(${dx * 0.45}px, ${dy * 0.45}px)` }, { transform: 'translate(0,0)' }], { duration: 240 * t, easing: 'ease-out' })
  },

  /* wind up, shoot something that travels, impact */
  async projectile({ scene, a, b, colour, o }) {
    const t = o.speed || 1
    const dx = b.x - a.x, dy = b.y - a.y
    await run(scene.actor.mid, [{ transform: 'translate(0,0)' }, { transform: `translate(${-dx * 0.07}px, ${-dy * 0.07}px)` }], { duration: 160 * t, easing: 'ease-out' })
    const size = Math.max(14, a.w * (o.big ? 0.42 : 0.28))
    const shot = fire(scene, a, b, colour, o, size)
    run(scene.actor.mid, [{ transform: `translate(${-dx * 0.07}px, ${-dy * 0.07}px)` }, { transform: 'translate(0,0)' }], { duration: 260 * t })
    await shot
    if (o.shake) shakeScene(scene.root)
    await impact(scene.fx, b, colour, size * 2.6)
  },

  /* charge up, then a wide beam across the scene */
  async beam({ scene, a, b, colour, o }) {
    const charge = spawn(scene.fx, { ...shapeStyle('orb', colour, a.w * 0.5), transform: `translate(${a.x - a.w * 0.25}px, ${a.y - a.w * 0.25}px) scale(0.1)` })
    await run(charge, [
      { transform: `translate(${a.x - a.w * 0.25}px, ${a.y - a.w * 0.25}px) scale(0.1)`, opacity: 1 },
      { transform: `translate(${a.x - a.w * 0.25}px, ${a.y - a.w * 0.25}px) scale(1.4)`, opacity: 1 },
    ], { duration: 380, easing: 'ease-in' })
    const len = Math.hypot(b.x - a.x, b.y - a.y)
    const ang = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI
    const th = a.w * (o.thin ? 0.12 : 0.3)
    const beam = spawn(scene.fx, {
      width: `${len}px`, height: `${th}px`, borderRadius: `${th}px`, transformOrigin: '0 50%',
      background: `linear-gradient(180deg, ${colour}, #fff 50%, ${colour})`, boxShadow: `0 0 18px ${colour}`,
      transform: `translate(${a.x}px, ${a.y - th / 2}px) rotate(${ang}deg) scaleX(0)`,
    })
    const base = `translate(${a.x}px, ${a.y - th / 2}px) rotate(${ang}deg)`
    await run(beam, [{ transform: `${base} scaleX(0)` }, { transform: `${base} scaleX(1)` }], { duration: 160, easing: 'ease-out' })
    if (o.shake !== false) shakeScene(scene.root)
    impact(scene.fx, b, colour, a.w)
    await sleep(320)
    await run(beam, [{ opacity: 1 }, { opacity: 0 }], { duration: 220 })
    drop(charge, beam)
  },

  /* leave the scene upwards, come down on the target */
  async flyBy({ scene, a, b, colour, o }) {
    const t = o.speed || 1
    const dx = b.x - a.x, dy = b.y - a.y
    await run(scene.actor.mid, [{ transform: 'translate(0,0)', opacity: 1 }, { transform: `translate(${-8}px, ${-a.sh}px)`, opacity: 0 }], { duration: 300 * t, easing: 'ease-in' })
    await sleep(120 * t)
    await run(scene.actor.mid, [{ transform: `translate(${dx * 0.7}px, ${-a.sh}px)`, opacity: 0 }, { transform: `translate(${dx * 0.8}px, ${dy * 0.8}px)`, opacity: 1 }], { duration: 180 * t, easing: 'ease-in' })
    impact(scene.fx, b, colour, a.w * 0.9)
    await run(scene.actor.mid, [{ transform: `translate(${dx * 0.8}px, ${dy * 0.8}px)` }, { transform: 'translate(0,0)' }], { duration: 320 * t, easing: 'ease-out' })
  },

  /* a ring of fire / wind spinning around the target */
  async vortex({ scene, a, b, colour }) {
    const size = a.w * 1.1
    const ring = spawn(scene.fx, {
      width: `${size}px`, height: `${size}px`, borderRadius: '50%', border: `4px dashed ${colour}`, boxShadow: `0 0 14px ${colour}, inset 0 0 14px ${colour}`,
      transform: `translate(${b.x - size / 2}px, ${b.y - size / 2}px) scale(0.3)`,
    })
    const at = `translate(${b.x - size / 2}px, ${b.y - size / 2}px)`
    await run(ring, [
      { transform: `${at} scale(0.3) rotate(0deg)`, opacity: 0 },
      { transform: `${at} scale(1) rotate(360deg)`, opacity: 1, offset: 0.3 },
      { transform: `${at} scale(1) rotate(900deg)`, opacity: 1, offset: 0.8 },
      { transform: `${at} scale(0.6) rotate(1080deg)`, opacity: 0 },
    ], { duration: 950, easing: 'linear' })
    drop(ring)
  },

  /* aura on the user, a wave drifts to the target and settles on it */
  async statusCast({ scene, a, b, colour, o }) {
    const size = a.w * 0.9
    const aura = spawn(scene.fx, { ...shapeStyle('ring', colour, size), transform: `translate(${a.x - size / 2}px, ${a.y - size / 2}px) scale(0.4)` })
    run(scene.actor.mid, [{ transform: 'scale(1)' }, { transform: 'scale(1.1)' }, { transform: 'scale(1)' }], { duration: 420 })
    await run(aura, [
      { transform: `translate(${a.x - size / 2}px, ${a.y - size / 2}px) scale(0.4)`, opacity: 1 },
      { transform: `translate(${a.x - size / 2}px, ${a.y - size / 2}px) scale(1.4)`, opacity: 0 },
    ], { duration: 420 })
    drop(aura)
    await fire(scene, a, b, colour, { shape: o.shape || 'orb', count: 3, speed: 1.2 }, Math.max(10, a.w * 0.2))
    const halo = spawn(scene.fx, { ...shapeStyle('ring', colour, a.w), transform: `translate(${b.x - a.w / 2}px, ${b.y - a.w / 2}px) scale(1.4)` })
    await run(halo, [
      { transform: `translate(${b.x - a.w / 2}px, ${b.y - a.w / 2}px) scale(1.4)`, opacity: 0 },
      { transform: `translate(${b.x - a.w / 2}px, ${b.y - a.w / 2}px) scale(0.9)`, opacity: 1, offset: 0.4 },
      { transform: `translate(${b.x - a.w / 2}px, ${b.y - a.w / 2}px) scale(0.9)`, opacity: 0 },
    ], { duration: 520 })
    drop(halo)
  },

  /* glow and rising sparkles on the user (copies split off for Double Team / Copycat) */
  async selfBuff({ scene, a, colour, o }) {
    if (o.copies) {
      const ghosts = [0, 1].map(() => scene.actor.img.cloneNode(true))
      ghosts.forEach((g, i) => {
        Object.assign(g.style, { position: 'absolute', opacity: '0.55', pointerEvents: 'none', filter: `drop-shadow(0 0 5px ${colour})` })
        scene.actor.mid.appendChild(g)
        run(g, [{ transform: g.style.transform || 'translate(-50%,-100%)' }, { transform: `translate(calc(-50% + ${(i ? 1 : -1) * a.w * 0.7}px), -100%)` }, { transform: 'translate(-50%,-100%)' }], { duration: 650 }).then(() => drop(g))
      })
    }
    const sparks = Array.from({ length: 8 }, (_, i) => {
      const s = spawn(scene.fx, { width: '6px', height: '6px', borderRadius: '50%', background: colour, boxShadow: `0 0 6px ${colour}` })
      const x = a.x + (i - 3.5) * (a.w / 8)
      return run(s, [
        { transform: `translate(${x}px, ${a.y + a.h * 0.4}px)`, opacity: 1 },
        { transform: `translate(${x}px, ${a.y - a.h * 0.7}px)`, opacity: 0 },
      ], { duration: 700 + i * 40, easing: 'ease-out' }).then(() => drop(s))
    })
    await Promise.all([
      run(scene.actor.mid, [{ filter: 'brightness(1)' }, { filter: `brightness(1.8) drop-shadow(0 0 8px ${colour})` }, { filter: 'brightness(1)' }], { duration: 700 }),
      ...sparks,
    ])
  },
}

export async function playMove({ choreo, opts = {}, colour = '#fff', scene }) {
  const fn = CHOREOS[choreo] || CHOREOS.lunge
  const a = centre(scene, scene.actor)
  const b = centre(scene, scene.target)
  try { await fn({ scene, a, b, colour, o: opts }) } catch { /* scene was removed */ }
}

/* The target is hit: flash, recoil, shake */
export async function playHit(scene, who, big) {
  const amp = big ? 10 : 6
  await run(who.mid, [
    { transform: 'translate(0,0)', filter: 'brightness(1)' },
    { transform: `translate(${-amp}px, 0)`, filter: 'brightness(3) saturate(0.2)' },
    { transform: `translate(${amp}px, 0)`, filter: 'brightness(1)' },
    { transform: `translate(${-amp * 0.6}px, 0)`, filter: 'brightness(2.2) saturate(0.4)' },
    { transform: `translate(${amp * 0.4}px, 0)`, filter: 'brightness(1)' },
    { transform: 'translate(0,0)', filter: 'brightness(1)' },
  ], { duration: 420 })
}

/* The attack was blocked or dodged: a shield flash instead of a recoil */
export async function playBlock(scene, who, colour = '#7cc4ff') {
  const b = centre(scene, who)
  const size = b.w * 1.15
  const shield = spawn(scene.fx, {
    width: `${size}px`, height: `${size}px`, borderRadius: '50%', border: `4px solid ${colour}`,
    background: `radial-gradient(circle, rgba(124,196,255,0.05), rgba(124,196,255,0.45))`, boxShadow: `0 0 14px ${colour}`,
    transform: `translate(${b.x - size / 2}px, ${b.y - size / 2}px) scale(0.6)`,
  })
  await run(shield, [
    { transform: `translate(${b.x - size / 2}px, ${b.y - size / 2}px) scale(0.6)`, opacity: 0 },
    { transform: `translate(${b.x - size / 2}px, ${b.y - size / 2}px) scale(1)`, opacity: 1, offset: 0.3 },
    { transform: `translate(${b.x - size / 2}px, ${b.y - size / 2}px) scale(1.05)`, opacity: 0 },
  ], { duration: 520 })
  drop(shield)
}

export async function playFaint(who) {
  await run(who.mid, [{ transform: 'translate(0,0)', opacity: 1 }, { transform: 'translate(0, 40px)', opacity: 0 }], { duration: 700, easing: 'ease-in' })
}

export async function playWin(who) {
  await run(who.mid, [{ transform: 'translateY(0)' }, { transform: 'translateY(-14px)' }, { transform: 'translateY(0)' }, { transform: 'translateY(-10px)' }, { transform: 'translateY(0)' }], { duration: 700 })
}

/* "-5" / "Blocked 3" / "Missed!" floating up from a sprite */
export function floatText(scene, who, text, colour) {
  const b = centre(scene, who)
  const el = spawn(scene.fx, {
    color: colour, fontWeight: '900', fontSize: `${Math.max(12, b.sw * 0.07)}px`, whiteSpace: 'nowrap',
    textShadow: '0 0 3px #000, 0 2px 3px #000, 1px 1px 0 #000, -1px -1px 0 #000',
    transform: `translate(${b.x}px, ${b.y - b.h / 2}px) translateX(-50%)`,
  }, text)
  return run(el, [
    { transform: `translate(${b.x}px, ${b.y - b.h / 2}px) translateX(-50%)`, opacity: 1 },
    { transform: `translate(${b.x}px, ${b.y - b.h / 2 - b.sh * 0.18}px) translateX(-50%)`, opacity: 1, offset: 0.7 },
    { transform: `translate(${b.x}px, ${b.y - b.h / 2 - b.sh * 0.22}px) translateX(-50%)`, opacity: 0 },
  ], { duration: 1200, easing: 'ease-out' }).then(() => drop(el))
}
