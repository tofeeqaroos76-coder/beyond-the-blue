import {millFloor} from './uplands.js'
import {footLevel} from './footpath.js'
import {beaconFloor} from './lighthouse.js'
import * as villageGeometry from './villages.js'
import * as marinaGeometry from './marina.js'
import { Vector3, MathUtils } from './three.module.js'
import { route, routeOffset, tangent, bridgeStart, bridgeEnd, pierStations } from './route.js'

const {clamp} = MathUtils
const pitchLimit = Math.PI / 2 - .015
const keys = new Set([
  'KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'KeyQ', 'KeyE', 'ShiftLeft', 'ShiftRight'
])

// A low pass may go under the deck. Resolve along the nearest face instead
// of forcing the camera above the entire railway whenever it crosses a rail.
function clearTrack(p, trainS) {
  if (p.y > 32) return
  const center = route(-p.x)
  const dz = p.z - center.z
  if (Math.abs(dz) > 5) return
  const axis = tangent(-p.x).setY(0).normalize()
  const side = new Vector3(axis.z, 0, -axis.x)
  const station = -p.x - dz * axis.z * axis.x
  const across = dz * side.z
  const abs = Math.abs(across)
  const shift = amount => p.addScaledVector(side, across < 0 ? -amount : amount)
  const onBridge = station >= bridgeStart && station <= bridgeEnd
  if (onBridge && abs < 2.46 && p.y < 7.08) {
    if (p.y > 4.88) {
      const below = p.y - 4.88
      const above = 7.08 - p.y
      if (2.46 - abs < Math.min(below, above)) shift(2.46 - abs)
      else p.y = below < above ? 4.88 : 7.08
    }
    if (p.y <= 4.88) {
      // Account for the wider caps just below the deck.
      const cap = MathUtils.smoothstep(p.y, 3.68, 4.03)
      const width = 1.2 + .35 * cap
      const span = 1.59 + .56 * cap
      const pitch = pierStations[1] - pierStations[0]
      const i = Math.round((station - pierStations[0]) / pitch)
      if (i >= 0 && i < pierStations.length) {
        const along = (station - pierStations[i]) / -axis.x
        if (Math.abs(along) < width && abs < span) {
          if (span - abs < width - Math.abs(along)) shift(span - abs)
          else p.addScaledVector(axis, (along < 0 ? -width : width) - along)
        }
      }
    }
  }
  if (Math.abs(trainS - station) < 21 && abs < 1.97 && p.y >= center.y - .3) {
    const clearance = center.y + 5.12 - p.y
    if (clearance <= 0) return
    if (clearance < 1.97 - abs) p.y += clearance
    else shift(1.97 - abs)
  }
}

export function createFlight(canvas, camera, terrainHeight, getTrainS = () => Infinity) {
  const p = camera.position
  const held = new Set()
  const fingers = new Map()
  const velocity = new Vector3()
  const step = new Vector3()
  const before = new Vector3()
  const direction = new Vector3()
  const stick = {x:0, z:0, y:0}
  const pad = touchPad(stick)
  let active = false, moved = false, dragged = false
  let yaw = 0, pitch = 0, targetYaw = 0, targetPitch = 0, dolly = 0

  function release() {
    held.clear()
    fingers.clear()
    pad.reset()
    velocity.set(0,0,0)
    dolly = 0
    targetYaw = yaw
    targetPitch = pitch
  }

  function align() {
    camera.getWorldDirection(direction)
    yaw = targetYaw = Math.atan2(-direction.x, -direction.z)
    pitch = targetPitch = clamp(Math.asin(clamp(direction.y, -1, 1)), -pitchLimit, pitchLimit)
    camera.rotation.set(pitch, yaw, 0, 'YXZ')
    moved = true
  }

  function contain() {
    p.x = clamp(p.x, -1450, 1450)
    p.z = clamp(p.z, -1350, 700)
    villageGeometry.villageWalls(p)
    marinaGeometry.marinaWalls(p)
    p.y = clamp(p.y, Math.max(.7, millFloor(p.x,p.z,p)+1.36, footLevel(p.x,p.z)+1.39, terrainHeight(p.x,p.z) + 1.25, (marinaGeometry.marinaFloor?.(p.x,p.z) ?? -100)+1.28), 479)
    const roof=villageGeometry.villageFloor?.(p.x,p.z)
    if(roof>0)p.y=Math.max(p.y,roof+1.04)
    const dx=p.x-198.5,dz=p.z-91.4,r=Math.hypot(dx,dz)
    if(r<2.82&&p.y<27.6){
      p.x=198.5+(r>.0001?2.82*dx/r:2.6)
      p.z=91.4+(r>.0001?2.82*dz/r:0)
    }
    p.y=Math.max(p.y,beaconFloor(p.x,p.z)+1.2)
    if(-p.x>=904 && -p.x<=953) {
      const pt=route(-p.x)
      if (p.z-pt.z>1.9 && p.z-pt.z<8.65) p.y=Math.max(p.y,pt.y+2.02)
    }
    clearTrack(p, getTrainS())
  }

  function enter() {
    active = true
    release()
    pad.show(true)
    if (document.activeElement?.id === 'view') document.activeElement.blur()
    contain()
    align()
  }

  function exit() {
    active = false
    release()
    pad.show(false)
  }

  function warp(place) {
    if (!active) return
    release()
    if(place==='beacon'){
      p.set(160,14,103)
      camera.lookAt(195,11,92)
    } else if(place==='port'){
      p.set(-958,13,-43)
      camera.lookAt(-911,6,14)
    } else if(place==='dock'){
      p.set(-879,10,-11)
      camera.lookAt(-928,5,12)
    } else if(place==='mill'){
      p.set(-1100,109.8,226)
      camera.lookAt(-1086,110.6,243)
    } else if(place==='pass'){
      p.set(-868.1,74.57,171.69)
      camera.lookAt(-869.4,74.18,128)
    } else if(place==='grove'){
      p.set(-772,18,105)
      camera.lookAt(-805,22,110)
    } else if(place==='lane'){
      p.set(-768,67,172)
      camera.lookAt(-792,65.95,166)
    } else if(place==='cafe'){
      p.set(-916,4.55,26.2)
      camera.lookAt(-933,5.7,31)
    } else if(place==='dune'){
      p.set(-702,12,65)
      camera.lookAt(-700,11,55)
    } else if(place==='fish'){
      p.set(-905.38,3.10,-3.97)
      camera.lookAt(-906.56,-.4,-2.64)
    } else if(place==='chime'){
      p.set(-939.92,27.825,100.025)
      camera.lookAt(-939.965,27.94,99.23)
    } else if(place==='berth'){
      p.set(-909.29,3.14,-5.2)
      camera.lookAt(-907.15,0,-2.4)
    } else if(place==='alps'){
      p.set(-690,162,143)
      camera.lookAt(-1010,141,522)
    } else if(place==='station'){
      p.set(-944,27,101.86)
      camera.lookAt(-929,26.3,101.7)
    } else if(place==='village'){
      p.set(-727,85,201)
      camera.lookAt(-772,66,153)
    } else if(Array.isArray(place) && place.length===6){
      p.set(...place.slice(0,3))
      camera.lookAt(...place.slice(3,6))
    } else if(place==='train'){
      const station=getTrainS()
      p.copy(routeOffset(station+31,15,5))
      camera.lookAt(routeOffset(station,0,2))
    } else if (place === 'sea') {
      p.set(-38,1.1,13)
      camera.lookAt(25,9.8,0)
    } else if (place === 'high') {
      p.set(-180,135,225)
      camera.lookAt(110,2,-120)
    } else if (place === 'cape') {
      p.copy(routeOffset(700, 13, 1.65))
      p.y = Math.max(p.y, terrainHeight(p.x,p.z) + 1.65)
      camera.lookAt(routeOffset(675, -63, -6))
    } else return
    contain()
    align()
  }

  window.addEventListener('blur', release)
  document.addEventListener('visibilitychange', release)
  window.addEventListener('keydown', event => {
    if (!active || event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey || !keys.has(event.code)) return
    if (event.target.closest?.('input,textarea,select,[contenteditable]')) return
    if (!event.code.startsWith('Shift')) event.preventDefault()
    held.add(event.code)
  })
  window.addEventListener('keyup', event => held.delete(event.code))
  canvas.addEventListener('pointerdown', event => {
    if (!active || event.button !== 0 || fingers.size >= 2) return
    if (event.target === canvas && document.activeElement?.matches('select,button,input')) document.activeElement.blur()
    dragged = !!fingers.size
    fingers.set(event.pointerId, {x:event.clientX, y:event.clientY})
    canvas.setPointerCapture(event.pointerId)
  })
  canvas.addEventListener('pointermove', event => {
    const last = fingers.get(event.pointerId)
    if (!active || !last) return
    const x = event.clientX, y = event.clientY
    const dx = x - last.x, dy = y - last.y
    if (!dragged && dx*dx + dy*dy < 16) return
    dragged = true
    if (fingers.size === 2) {
      const other = [...fingers.values()].find(point => point !== last)
      const old = Math.hypot(other.x-last.x, other.y-last.y)
      const next = Math.hypot(other.x-x, other.y-y)
      dolly = clamp(dolly + (next-old) * .064, -26, 26)
    } else {
      const sensitivity = 2.2 / Math.max(300, canvas.clientHeight)
      targetYaw -= dx * sensitivity
      targetPitch = clamp(targetPitch - dy * sensitivity, -pitchLimit, pitchLimit)
    }
    last.x = x
    last.y = y
  })
  for (const type of ['pointerup','pointercancel','lostpointercapture']) {
    canvas.addEventListener(type, event => fingers.delete(event.pointerId))
  }
  canvas.addEventListener('click', e => {
    if (active && dragged) e.stopImmediatePropagation()
  }, true)
  canvas.addEventListener('wheel', event => {
    if (!active || event.ctrlKey) return
    event.preventDefault()
    const factor = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1
    dolly = clamp(dolly - event.deltaY * factor * .032, -26, 26)
  }, {passive:false})

  const key = (a,b) => Number(held.has(a) || held.has(b))
  function tick(dt) {
    if (!active) return false
    dt = clamp(dt, 0, .1)
    before.copy(p)
    let changed = moved
    moved = false
    if (yaw !== targetYaw || pitch !== targetPitch) {
      const damping = 1 - Math.exp(-dt * 27)
      yaw += (targetYaw - yaw) * damping
      pitch += (targetPitch - pitch) * damping
      if (Math.abs(targetYaw - yaw) < .00001) yaw = targetYaw
      if (Math.abs(targetPitch - pitch) < .00001) pitch = targetPitch
      camera.rotation.set(pitch, yaw, 0, 'YXZ')
      changed = true
    }

    const forward = key('KeyW','ArrowUp') - key('KeyS','ArrowDown') + stick.z
    const right = key('KeyD','ArrowRight') - key('KeyA','ArrowLeft') + stick.x
    const lift = key('KeyE') - key('KeyQ') + stick.y
    const ground=terrainHeight(p.x,p.z)
    const clearance=ground<0&&p.z<0?p.y+8:p.y-Math.max(0,ground)
    const scale = (.35+.65*MathUtils.smoothstep(clearance,1.8,12))*(1+2.8*MathUtils.smoothstep(clearance,12,175))
    const sprint = key('ShiftLeft','ShiftRight') ? 4.6 : 1
    const c = Math.cos(yaw), s = Math.sin(yaw)
    step.set(c*right-s*forward,lift,-s*right-c*forward).clampLength(0,1)
    step.multiplyScalar(11 * sprint * scale)
    velocity.lerp(step, 1 - Math.exp(-dt * (step.lengthSq() ? 7 : 10)))
    if (velocity.lengthSq() < .00004) velocity.set(0,0,0)
    step.copy(velocity).multiplyScalar(dt)
    if (Math.abs(dolly) > .001) {
      const travel = dolly * (1 - Math.exp(-dt * 10))
      dolly -= travel
      step.addScaledVector(camera.getWorldDirection(direction), travel * scale)
    } else dolly = 0

    // Keep fast movement from tunnelling through a narrow bridge pier.
    const n = Math.max(1, Math.ceil(step.length() / (clearance < 24 ? .38 : 2.5)))
    for (let i=0; i<n; i++) {
      p.addScaledVector(step, 1/n)
      contain()
    }
    return changed || !before.equals(p)
  }

  return {enter, exit, tick, warp, getPosition: () => p.toArray()}
}

function touchPad(stick) {
  const wrap = document.createElement('div')
  wrap.className = 'flight-touch'
  wrap.hidden = true
  wrap.innerHTML = `
  <style>
    .flight-touch { display:none; }
    @media (any-pointer:coarse) {
      .flight-touch:not([hidden]) {
        display:flex; position:absolute; left:var(--gutter); right:var(--gutter);
        bottom:calc(94px + env(safe-area-inset-bottom)); justify-content:space-between;
        align-items:center; pointer-events:none; user-select:none; -webkit-user-select:none;
      }
      .flight-touch .rudder,.flight-touch button {
        display:grid; place-items:center; border-radius:50%; pointer-events:auto;
        border:1px solid #fffc; background:#082e453b; color:#fff; touch-action:none;
        backdrop-filter:blur(5px); box-shadow:0 1px 8px #082e4526;
      }
      .flight-touch .rudder {
        width:clamp(78px,23vw,110px); aspect-ratio:1; position:relative;
      }
      .flight-touch i {
        display:block; width:32%; aspect-ratio:1; background:#fffc; border-radius:50%;
        box-shadow:0 1px 6px #082e4533; pointer-events:none;
      }
      .flight-touch svg { width:21px; height:21px; stroke:currentColor; stroke-width:1.6; fill:none; }
      .flight-touch .rudder svg { position:absolute; width:98%; height:98%; stroke-width:1.3; }
      .flight-touch button { width:44px; height:44px; }
      .flight-touch button+button { margin-top:9px; }
      .flight-touch button:active { background:#fff6; }
    }
  </style>
  <div class="rudder" aria-label="拖动摇杆平移">
    <svg viewBox="0 0 90 90" aria-hidden="true"><path d="M40 12l5 -4 5 4 M40 78l5 4 5 -4 M12 40l-4 5 4 5 M78 40l4 5 -4 5"/></svg>
    <i></i>
  </div>
  <div>
    <button type="button" aria-label="升高"><svg viewBox="0 0 24 24"><path d="M5 14l7 -7 7 7"/></svg></button>
    <button type="button" aria-label="降低"><svg viewBox="0 0 24 24"><path d="M5 10l7 7 7 -7"/></svg></button>
  </div>`
  document.getElementById('interface').append(wrap)
  const rudder = wrap.querySelector('.rudder'), nub = wrap.querySelector('i')
  let steering = null, climbing = null
  function center() {
    steering = null
    stick.x = stick.z = 0
    nub.style.transform = ''
  }
  function level() {
    climbing = null
    stick.y = 0
  }
  function reset() {
    center()
    level()
  }
  function steer(e) {
    if (e.pointerId !== steering) return
    const box = rudder.getBoundingClientRect()
    const r = box.width * .34
    const x = e.clientX - box.left - box.width/2
    const y = e.clientY - box.top - box.height/2
    const distance = Math.max(r, Math.hypot(x,y))
    stick.x = x / distance
    stick.z = -y / distance
    nub.style.transform = 'translate(' + stick.x*r + 'px,' + -stick.z*r + 'px)'
  }
  rudder.addEventListener('pointerdown', e => {
    if (steering !== null) return
    steering = e.pointerId
    rudder.setPointerCapture(steering)
    steer(e)
  })
  rudder.addEventListener('pointermove', steer)
  wrap.querySelectorAll('button').forEach((button, i) => {
    button.addEventListener('pointerdown', e => {
      if (climbing !== null) return
      climbing = e.pointerId
      button.setPointerCapture(climbing)
      stick.y = i ? -1 : 1
    })
  })
  for (const type of ['pointerup','pointercancel','lostpointercapture']) {
    wrap.addEventListener(type, e => {
      if (e.pointerId === steering) center()
      if (e.pointerId === climbing) level()
    })
  }
  return {reset, show(value){wrap.hidden = !value}}
}
