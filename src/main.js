import {grassMode,modes,setTrainWake} from './lea.js'
import {makeWalk} from './stroll.js'
import {createFootpath} from './footpath.js'
import {createUplands} from './uplands.js'
import {breeze, strength} from './breeze.js'
import {diffusionBuffer,coastalLight} from './diffusion.js'
import { createMarina } from './marina.js'
import { createBeacon } from './lighthouse.js'
import { createVillages } from './villages.js'
import * as THREE from './three.module.js'
import { route, routeOffset, tangent, right, terrainHeight, trackStart, trackEnd } from './route.js'
import { createLandscape } from './landscape.js'
import { createTrain } from './train.js'
import { createAtmosphere } from './atmosphere.js'
import { buildScenery } from './scenery.js'

import { createGulls } from './gulls.js'
import { createShoal } from './shoal.js'
import { createFlight } from './flight.js'

const canvas = document.querySelector('#world')
const query = new URLSearchParams(location.search)
const fixedFrame = query.get('still') === '1'
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
const views = ['coast', 'bridge', 'train', 'cabin', 'salon', 'field', 'aerial', 'cab', 'harbor', 'islet', 'stroll', 'free', 'flight']
const state = {
  view: views.includes(query.get('shot')) ? query.get('shot') : 'coast',
  sky:query.get("sky")==="volume"?"volume":"painted",
  speed: 1,
  dusk: query.get("dusk")==='1'?1:0,
  wind: query.has('wind') ? THREE.MathUtils.clamp(+query.get('wind')||0,0,1.55):.82,
  paused: fixedFrame || reducedMotion,
  auto: !fixedFrame && !reducedMotion,
  quality: ['low', 'medium', 'high'].includes(query.get('quality')) ? query.get('quality') : 'medium',
}

let lightMix=state.dusk
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xaed5ef)
scene.fog = new THREE.FogExp2(0x83c1eb, 0.00109)
const camera = new THREE.PerspectiveCamera(43, 1, 0.085, 9300)
const renderer = new THREE.WebGLRenderer({ canvas, alpha: false, antialias: true, powerPreference: 'high-performance' })
renderer.toneMapping = THREE.NeutralToneMapping
renderer.toneMappingExposure = 1.02
renderer.shadowMap.type = THREE.PCFShadowMap

const getState = () => ({ ...state })
const publish = () => window.dispatchEvent(new CustomEvent('journeychange', { detail: getState() }))
const skyLight = new THREE.HemisphereLight(0xe1f2ff, 0x86c7d9, 1.77)
const sun = new THREE.DirectionalLight(0xffefd2, 3.04)
sun.castShadow = true
sun.shadow.camera.left = -67
sun.shadow.camera.right = 67
sun.shadow.camera.top = 67
sun.shadow.camera.bottom = -67
sun.shadow.camera.near = 5
sun.shadow.camera.far = 235
sun.shadow.camera.updateProjectionMatrix()
sun.shadow.bias = -0.00046
sun.shadow.normalBias = 0.045
sun.shadow.radius = 2.5
scene.add(skyLight, sun, sun.target)
const sunOffset = new THREE.Vector3(-0.58, 0.87, 0.53).normalize().multiplyScalar(120)
const tintDay=new THREE.Color(0xfff3de),tintEvening=new THREE.Color(0xff9950)
const mistDay=new THREE.Color(0x83c1eb),mistEvening=new THREE.Color(0x996f99)
const daylight = new THREE.Color(0xe1f2ff), twilit = new THREE.Color(0x9fb4ff)
const sunDirection = sunOffset.clone().normalize()
scene.environment = reflectionSky(sunDirection)
scene.environmentIntensity = 0.38

function reflectionSky(lightDirection) {
  const width = 128
  const height = 64
  const p = new Uint8Array(width * height * 4)
  const horizon = new THREE.Color(0xd1e9f3)
  const zenith = new THREE.Color(0x438ec9)
  const water = new THREE.Color(0x347879)
  const foam = new THREE.Color(0xe7edf0)
  const sample = new THREE.Color()
  const direction = new THREE.Vector3()
  for (let y = 0; y < height; y++) {
    const latitude = Math.PI * ((y + 0.5) / height - 0.5)
    const elevation = Math.sin(latitude)
    for (let x = 0; x < width; x++) {
      const azimuth = Math.PI * 2 * ((x + 0.5) / width - 0.5)
      direction.set(Math.cos(azimuth) * Math.cos(latitude), elevation, Math.sin(azimuth) * Math.cos(latitude))
      if (elevation >= 0) {
        sample.copy(horizon).lerp(zenith, elevation ** 0.66)
        const clouds = (Math.cos(azimuth * 2.2 + elevation * 6.1) + 0.50 * Math.sin(azimuth * 4.8)) * 0.4
        sample.lerp(foam, Math.max(0, clouds) * Math.exp(-((elevation - 0.22) ** 2) * 13.0))
        sample.lerp(foam, Math.exp((direction.dot(lightDirection) - 1) * 43.0))
      } else {
        sample.copy(horizon).lerp(water, Math.min(1, -elevation * 4.0))
      }
      sample.convertLinearToSRGB()
      const i = (y * width + x) * 4
      p[i] = Math.round(255 * sample.r)
      p[i + 1] = Math.round(255 * sample.g)
      p[i + 2] = Math.round(255 * sample.b)
      p[i + 3] = 255
    }
  }
  const map = new THREE.DataTexture(p, width, height)
  map.mapping = THREE.EquirectangularReflectionMapping
  map.colorSpace = THREE.SRGBColorSpace
  map.minFilter = map.magFilter = THREE.LinearFilter
  map.needsUpdate = true
  return map
}

const stage=async (name,portion)=>{
  performance.mark(name)
  const bar=document.getElementById("loading-stage")
  if(bar){bar.style.transform="scaleX("+portion+")";await new Promise(r=>requestAnimationFrame(r))}
}
await stage('terrain',.11)
const landscape = createLandscape(scene)
const pathWalk=createFootpath(scene), uplands=createUplands(scene,breeze)
await stage('water',.33)
const atmosphere = createAtmosphere(scene,renderer)
await stage("meadows",.50)
let walkingTime=0
const stroll=makeWalk()
const scenery = buildScenery(scene, { route, tangent, right, terrainHeight })
await stage('marina',.68)
const marina=createMarina(scene,breeze,atmosphere.tide), beacon=createBeacon(scene), villages=createVillages(scene,breeze)
const localSun=new THREE.Vector3()
const gulls=createGulls(scene)
const shoal=createShoal(scene,atmosphere.tide)
await stage('train',.82)
const train = createTrain(atmosphere.skyLight)
scene.add(train.group)

const post = new THREE.Scene()
const postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2)
postCamera.position.z = 1
const size = new THREE.Vector2()
const target = new THREE.WebGLRenderTarget(1, 1, {
  type: THREE.HalfFloatType,
  depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType),
})
const settings = {
  low: { ratio: 0.78, shadow: 0, samples: 0 },
  medium: { ratio: 1.35, shadow: 1024, samples: 2 },
  high: { ratio: 1.85, shadow: 2048, samples: 4 },
}
const glow=diffusionBuffer(target)
const lensBlur = { field: 0.37, cabin: 0.14, salon: 0.28 }
const lens = new THREE.ShaderMaterial({
  depthTest: false,
  depthWrite: false,
  uniforms: {
    ...glow.uniforms,
    image: { value: target.texture },
    depthMap: { value: target.depthTexture },
    resolution: { value: size },
    near: { value: camera.near },
    far: { value: camera.far },
    focusDistance: { value: 20 },
    blur: { value: 1 },
    blurLimit: { value: 5.4 },
    shutter: { value: 0 },
    previousViewProjection: { value: new THREE.Matrix4() },
    inverseViewProjection: { value: new THREE.Matrix4() },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    varying vec2 vUv;
    uniform sampler2D image;
    uniform sampler2D depthMap;
    uniform vec2 resolution;
    uniform float near;
    uniform float far;
    uniform float focusDistance;
    uniform float blur;
    uniform float blurLimit;
    uniform float shutter;
    uniform mat4 previousViewProjection;
    uniform mat4 inverseViewProjection;
    float eyeDepth(vec2 uv) {
      float d = texture2D(depthMap, uv).r;
      return near * far / (far + d * (near - far));
    }
    float circle(vec2 uv) {
      float d = eyeDepth(uv);
      float foreground = max(0.0, (focusDistance-d)/max(d,0.25));
      float background = max(0.0, (d-focusDistance)/d);
      return min(blurLimit, blur * (foreground*7.0+background*2.4));
    }
    ${coastalLight}
    void main() {
      vec3 color = texture2D(image, vUv).rgb;
      if (shutter > 0.0) {
        float raw = texture2D(depthMap, vUv).r;
        float depth = near * far / (far + raw * (near - far));
        if (depth < 35.0) {
          vec4 world = inverseViewProjection * vec4(vUv*2.0-1.0,raw*2.0-1.0,1.0);
          vec4 previous = previousViewProjection * (world/world.w);
          if (previous.w > 0.0) {
            vec2 travel = (vUv-(previous.xy/previous.w*0.5+0.5))*resolution*shutter;
            float distancePx = length(travel);
            if (distancePx > 0.30) {
              vec2 direction = travel * (min(distancePx, 2.6) / (distancePx * resolution));
              vec2 at1 = vUv - direction * 0.48;
              vec2 at2 = vUv - direction;
              float edge1 = 1.0-smoothstep(depth*0.09,depth*0.30,abs(eyeDepth(at1)-depth));
              float edge2 = 1.0-smoothstep(depth*0.09,depth*0.30,abs(eyeDepth(at2)-depth));
              color = (color + texture2D(image,at1).rgb*edge1*0.48 + texture2D(image,at2).rgb*edge2*0.26)/(1.0+edge1*0.48+edge2*0.26);
            }
          }
        }
      }
      float radius = blur > 0.0 ? circle(vUv) : 0.0;
      if (radius > 0.35) {
        float total = 1.0;
        for (int tap = 0; tap < 12; tap++) {
          float i = float(tap);
          float angle = i * 2.39996323;
          float ring = sqrt((i + 1.0) / 12.0);
          vec2 offset = vec2(cos(angle),sin(angle)) * radius * ring / resolution;
          vec2 at = vUv + offset;
          float weight = mix(0.19,1.0,smoothstep(0.0,max(radius,0.5),circle(at)));
          color += texture2D(image, at).rgb * weight;
          total += weight;
        }
        color /= total;
      }
      gl_FragColor = vec4(softSun(color,radius), 1.0);
      #include <colorspace_fragment>
    }`,
})
post.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), lens))
const dissolve = new THREE.Scene()
const outgoingFrame = new THREE.FramebufferTexture(1, 1)
const dissolveMaterial = new THREE.ShaderMaterial({
  depthTest: false,
  depthWrite: false,
  transparent: true,
  uniforms: { image: { value: outgoingFrame }, opacity: { value: 0 } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    varying vec2 vUv;
    uniform sampler2D image;
    uniform float opacity;
    void main() { gl_FragColor = vec4(texture2D(image, vUv).rgb, opacity); }
  `,
})
dissolve.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), dissolveMaterial))

let s = query.has('s') && Number.isFinite(Number(query.get('s')))
  ? THREE.MathUtils.clamp(Number(query.get('s')), trackStart + 32, trackEnd - 32)
  : startFor(state.view)
const flight=createFlight(canvas,camera,terrainHeight,()=>s)
let age = query.has('t') ? (+query.get('t')||0) : 8
let viewAge = 0
let last = performance.now()
let cut = true
let dirty = true
let focus = 0
let trainOffsets
let renderedFrames = 0
let sceneCalls = 0
let sceneTriangles = 0
const dissolveDuration = 1.06
let dissolveRemaining = 0
const aim = new THREE.Vector3()
const targetAim = new THREE.Vector3()
const destination = new THREE.Vector3()
const up = new THREE.Vector3(0, 1, 0)
const trainBasis = new THREE.Matrix4()
const previousViewProjection = new THREE.Matrix4()
const currentViewProjection = new THREE.Matrix4()
const freePan = new THREE.Vector3()
const free = { azimuth: 0.45, elevation: 0.31, distance: 67, pointer: null, x: 0, y: 0 }

const itinerary=[
  ['coast',8,17],['bridge',72,12],['islet',119,10],['cabin',150,15],['aerial',-83,17],
  ['cab',-495,10],['train',-30,12],['salon',38,12],['field',686,15],['harbor',895,14]
]
function startFor(view) {
  if (view === 'harbor') return 921
  if (view === 'field') return 735
  if (view === 'cab') return -495
  return 8
}

function placeTrain() {
  if (train.cars?.length) {
    trainOffsets ??= train.cars.map(car => -car.position.x)
    train.cars.forEach((car, index) => placeCar(car, s + trainOffsets[index]))
  } else {
    placeCar(train.group, s)
  }
  train.updateConnector?.()
  train.group.updateMatrixWorld(true)
}

function placeCar(car, at) {
  car.position.copy(route(at))
  car.position.y -= 0.14
  const side = right(at)
  const back = tangent(at).negate()
  trainBasis.makeBasis(back, side.clone().cross(back).normalize(), side)
  car.quaternion.setFromRotationMatrix(trainBasis)
}

function viewFrame() {
  const flow = Math.sin(age * 0.29)
  focus = 0
  switch (state.view) {
    case 'coast':
      destination.copy(routeOffset(s + 64 + 2.1 * flow, 32, 6.4))
      targetAim.copy(routeOffset(s - 10, 14, 2.4))
      return 40
    case 'bridge':
      destination.copy(routeOffset(s + 54 + 1.4 * flow, 24.5, -5.62))
      destination.y=Math.max(.69,destination.y+.069*flow)
      targetAim.copy(routeOffset(s - 7, 12, -2.2))
      return 47
    case 'train':
      destination.copy(routeOffset(s + 31.6, 10.3 + 0.4 * flow, 3.38))
      targetAim.copy(routeOffset(s - 2, 2.3, 1.23))
      return 58
    case 'cabin':
    case 'salon': {
      const interior = train.interiorViews?.[state.view === 'salon' ? 2 : 0]
      const car = train.cars?.[interior?.carIndex ?? 0] ?? train.group
      destination.copy(car.localToWorld((interior?.position ?? new THREE.Vector3(2, 2, 0.8)).clone()))
      targetAim.copy(car.localToWorld((interior?.target ?? new THREE.Vector3(-8, 2, 0)).clone()))
      focus = state.view === 'cabin' ? 2.0 : 2.15
      return state.view === 'cabin' ? 60 : 65
    }
    case 'field':
      destination.copy(routeOffset(s + 35, 14, 0.5))
      destination.y = Math.max(1.25, terrainHeight(destination.x, destination.z) + 1.12)
      targetAim.copy(routeOffset(s - 6, -2.3, 1.55))
      focus = destination.distanceTo(routeOffset(s+15,0,1.6))
      return 46
    case 'aerial':
      destination.copy(routeOffset(s + 155, 152, 71))
      targetAim.copy(routeOffset(s - 95, 11, 27))
      return 47
    case 'cab':
      destination.copy(routeOffset(s + 21.35, 0, 2.56))
      targetAim.copy(routeOffset(s + 85, 0, 3.48))
      return 58
    case 'harbor': {
      // Sweep in from the small breakwater, leaving the rail and headland in frame.
      const angle=.108*(age-8)
      const u=Math.sin(angle)
      destination.set(-957+10.2*u,14.8-3.4*u,-43+7.5*u)
      targetAim.set(-910-2.8*u,5.65-1.6*u,14.3+6*u)
      return 58
    }
    case 'islet': {
      const phi=2.796+.51*Math.sin(.094*(age-8))
      const radius=46-5.1*Math.sin(age*.106)
      destination.set(198+radius*Math.cos(phi),12.1+2.7*Math.sin(age*.14),91+radius*Math.sin(phi))
      targetAim.set(195,11.2,91.4)
      return 53
    }
    case 'stroll': return stroll(walkingTime,destination,targetAim)
    case 'flight': return 61
    case 'free': {
      targetAim.copy(routeOffset(s, 0, 1.6)).add(freePan)
      const horizontal = free.distance * Math.cos(free.elevation)
      destination.set(horizontal * Math.sin(free.azimuth), free.distance * Math.sin(free.elevation), horizontal * Math.cos(free.azimuth)).add(targetAim)
      destination.y = Math.max(destination.y, terrainHeight(destination.x, destination.z) + 0.65, 0.8)
      return 48
    }
  }
}

function resize() {
  const width = Math.max(1, canvas.clientWidth || innerWidth)
  const height = Math.max(1, canvas.clientHeight || innerHeight)
  const {ratio} = settings[state.quality]
  const maxPixels = state.quality === 'high' ? 2800000 : 2000000
  renderer.setPixelRatio(Math.min(devicePixelRatio, ratio, Math.sqrt(maxPixels / (width * height))))
  renderer.setSize(width, height, false)
  renderer.getDrawingBufferSize(size)
  target.setSize(size.x, size.y)
  if (outgoingFrame.image.width !== size.x || outgoingFrame.image.height !== size.y) {
    outgoingFrame.dispose()
    outgoingFrame.image.width = size.x
    outgoingFrame.image.height = size.y
    outgoingFrame.needsUpdate = true
  }
  dissolveRemaining = 0
  camera.aspect = width / height
  camera.updateProjectionMatrix()
  cut = dirty = true
}

function setQuality(quality) {
  if (!Object.hasOwn(settings, quality)) return
  state.quality = quality
  const {shadow, samples} = settings[quality]
  renderer.shadowMap.enabled = shadow > 0
  if (sun.shadow.mapSize.x !== shadow && shadow > 0) {
    sun.shadow.mapSize.set(shadow, shadow)
    if (sun.shadow.map) {
      sun.shadow.map.dispose()
      sun.shadow.map = null
    }
  }
  if (target.samples !== samples) {
    target.dispose()
    target.samples = samples
  }
  resize()
  publish()
}

function useView(view) {
  if (!views.includes(view) || view === state.view) return
  if(state.view==='flight')flight.exit()
  if(view==='flight'){
    flight.enter()
    if(['cab','salon','cabin'].includes(state.view))flight.warp('train')
  }
  if(view==='stroll')walkingTime=0
  state.view = view
  viewAge = 0
  cut = true
  dirty = true
  publish()
}

function freezePreviousFrame() {
  if (fixedFrame || reducedMotion) return
  draw(1)
  renderer.copyFramebufferToTexture(outgoingFrame)
  dissolveRemaining = dissolveDuration
}

function advanceAuto(){
  if(!state.auto || dissolveRemaining>0)return
  const index=itinerary.findIndex(e=>e[0]===state.view)
  if(index<0||viewAge*state.speed<itinerary[index][2])return
  const next=itinerary[(index+1)%itinerary.length]
  freezePreviousFrame()
  s=next[1]
  useView(next[0])
}

function render(dt) {
  const shutter = (state.view === 'field' || state.view === 'cab') && !state.paused && !cut && dt < 0.08
    ? Math.min(0.9, 0.009 / dt)
    : 0
  const hasLens = true
  if (hasLens) {
    lens.uniforms.focusDistance.value = focus
    lens.uniforms.blur.value = state.quality==='low'?0:(lensBlur[state.view] ?? 0)
    lens.uniforms.blurLimit.value = state.view === 'field' ? 5.4 : 3.1
    lens.uniforms.shutter.value = shutter
    lens.uniforms.previousViewProjection.value.copy(previousViewProjection)
    lens.uniforms.inverseViewProjection.value.copy(currentViewProjection).invert()
    renderer.setRenderTarget(target)
  }
  renderer.render(scene, camera)
  sceneCalls = renderer.info.render.calls
  sceneTriangles = renderer.info.render.triangles
  if (hasLens) {
    glow.uniforms.sunset.value=lightMix
    glow.uniforms.travelTime.value=age
    glow.draw(renderer,postCamera,size)
    renderer.setRenderTarget(null)
    renderer.render(post, postCamera)
  }
  if (dissolveRemaining > 0 && dt < 0.08) {
    dissolveMaterial.uniforms.opacity.value = THREE.MathUtils.smoothstep(dissolveRemaining, 0, dissolveDuration)
    renderer.autoClear = false
    renderer.render(dissolve, postCamera)
    renderer.autoClear = true
  }
  previousViewProjection.copy(currentViewProjection)
  renderedFrames++
}

function draw(dt) {
  placeTrain()
  const fov = viewFrame() + Math.max(0, 1.3 - camera.aspect) * (state.view === 'coast' ? 23 : 11)
  // Reframe the train towards the middle of a portrait viewport.
  const portrait=1-THREE.MathUtils.smoothstep(camera.aspect,.59,1.32)
  if(portrait>0 && ['coast','bridge','train','field','aerial'].includes(state.view)){
    const centre=routeOffset(s+1,0,1.7)
    targetAim.lerp(centre,portrait*.89)
    if(state.view==='train' || state.view==='bridge'){
      destination.addScaledVector(tangent(s),portrait*13)
    }
  }
  const carMounted = state.view === 'cabin' || state.view === 'salon' || state.view === 'cab'
  if (state.view !== 'cabin' && state.view !== 'salon') {
    destination.y = Math.max(destination.y, terrainHeight(destination.x, destination.z) + 0.65)
  }
  const weight = cut || carMounted ? 1 : 1 - Math.exp(-dt * 7.8)
  if(state.view!=='flight'){
  camera.position.lerp(destination, weight)
  aim.lerp(targetAim, weight)
  camera.up.copy(up)
  camera.lookAt(aim)
  }
  if (camera.fov !== fov) {
    camera.fov = fov
    camera.updateProjectionMatrix()
  }
  camera.updateMatrixWorld()
  currentViewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  skyLight.color.copy(daylight).lerp(twilit,lightMix)
  skyLight.intensity=1.86-.59*lightMix
  sun.color.copy(tintDay).lerp(tintEvening,lightMix)
  sun.intensity=2.77-.66*lightMix
  scene.environmentIntensity=.38-.205*lightMix
  scene.fog.color.copy(mistDay).lerp(mistEvening,lightMix)
  if(['flight','free','harbor','islet','stroll'].includes(state.view)){
    camera.getWorldDirection(localSun)
    localSun.multiplyScalar(26).add(camera.position)
    localSun.y=Math.max(2.8,terrainHeight(localSun.x,localSun.z)+2.6)
    const grid=135/(sun.shadow.mapSize.x||1024)
    localSun.set(Math.round(localSun.x/grid)*grid,Math.round(localSun.y/grid)*grid,Math.round(localSun.z/grid)*grid)
    sun.target.position.copy(localSun)
  }else sun.target.position.copy(route(s))
  sun.position.copy(sun.target.position).add(sunOffset)
  train.sunlight?.forEach((light, i) => {
    light.position.x = 0.12 * Math.sin(age * 0.61 + i)
    light.position.z = 0.055 * Math.cos(age * 0.48 + i)
  })
  gulls(age,camera,s,lightMix)
  train.update?.(age,lightMix,state.wind,camera)
  strength.value=state.wind
  setTrainWake(s + (trainOffsets?.[0] ?? 0) + 9.6, state.speed * 4.95)
  landscape.update(age,camera)
  scenery.update?.(age,camera,lightMix,state.quality,state.wind)
  for(const place of [marina,beacon,villages,pathWalk,uplands,shoal]) place.update?.(age,camera,lightMix,state.quality,state.wind,s)
  const glass = Math.min(.92, .20*lightMix + (state.view==='aerial' ? .61 : state.view==='coast' ? .15 : .025))
  const sunAz = ['cabin','salon'].includes(state.view) ? -1.13 : state.view==='cab' ? -3.0 : state.view==='aerial' ? -.19 : .045
  atmosphere.update(age,camera,state.wind*(1.-.53*glass),glass,sunAz,lightMix)
  atmosphere.reflect(renderer,camera,train.group,size,state.quality,!['cabin','salon','field','cab'].includes(state.view),landscape.mirror)
  render(dt)
  cut = false
  dirty = false
}

function frame(now) {
  const dt = Math.min(Math.max((now - last) / 1000, 0.001), 0.07)
  last = now
  if (Math.abs(lightMix-state.dusk)>.0001) {
    lightMix=THREE.MathUtils.damp(lightMix,state.dusk,4.3,dt)
    if(Math.abs(lightMix-state.dusk)<.001)lightMix=state.dusk
    dirty=true
  }
  if (dissolveRemaining > 0) {
    dissolveRemaining = Math.max(0, dissolveRemaining - dt)
    dirty = true
  }
  if (!state.paused) {
    age += dt
    viewAge += dt
    if(state.view==='stroll')walkingTime+=dt*state.speed
    s += dt * state.speed * 4.95
    if (s > trackEnd - 32) {
      freezePreviousFrame()
      s = trackStart + 32
      cut = true
    } else advanceAuto()
  }
  if(state.view==='flight' && flight.tick(dt)) dirty=true
  if (!state.paused || dirty) draw(dt)
  requestAnimationFrame(frame)
}

function photo() {
  try {
    draw(1)
    const link = document.createElement('a')
    link.download = `beyond-the-blue-${state.view}.png`
    link.href = canvas.toDataURL('image/png')
    link.click()
    return true
  } catch (error) {
    console.warn('Could not capture the current view', error)
    return false
  }
}

canvas.addEventListener('contextmenu', event => {
  if (state.view === 'free') event.preventDefault()
})
canvas.addEventListener('pointerdown', event => {
  if (state.view !== 'free' || free.pointer !== null) return
  free.pointer = event.pointerId
  free.x = event.clientX
  free.y = event.clientY
  canvas.setPointerCapture(event.pointerId)
})
canvas.addEventListener('pointermove', event => {
  if (state.view !== 'free' || free.pointer !== event.pointerId) return
  const dx = event.clientX - free.x
  const dy = event.clientY - free.y
  free.x = event.clientX
  free.y = event.clientY
  if ((event.buttons & 2) || event.shiftKey) {
    const scale = free.distance * 0.0018
    const horizontal = new THREE.Vector3(Math.cos(free.azimuth), 0, -Math.sin(free.azimuth))
    freePan.addScaledVector(horizontal, -dx * scale).addScaledVector(up, dy * scale)
  } else {
    free.azimuth -= dx * 0.0055
    free.elevation = THREE.MathUtils.clamp(free.elevation + dy * 0.0049, -0.2, 1.48)
  }
  cut = dirty = true
})
canvas.addEventListener('lostpointercapture', () => { free.pointer = null })
canvas.addEventListener('wheel', event => {
  if (state.view !== 'free') return
  event.preventDefault()
  free.distance = THREE.MathUtils.clamp(free.distance * Math.exp(event.deltaY * 0.00085), 6, 500)
  cut = dirty = true
}, { passive: false })
// Tap a patch of open water. Back-project the touch onto the sea plane.
let press
canvas.addEventListener('pointerdown',e=>{press=[e.clientX,e.clientY,e.pointerId]})
canvas.addEventListener('pointerup',e=>{
  if(!press || e.pointerId!==press[2] || Math.hypot(e.clientX-press[0],e.clientY-press[1])>5 || state.paused)return
  const ray=new THREE.Vector3(2*e.clientX/innerWidth-1,1-2*e.clientY/innerHeight,.6).unproject(camera).sub(camera.position).normalize()
  if(ray.y>=-.007)return
  const point=camera.position.clone().addScaledVector(ray,-camera.position.y/ray.y)
  if(terrainHeight(point.x,point.z)<.08)atmosphere.ripple(point.x,point.z,age)
})
addEventListener('resize', resize)
new ResizeObserver(resize).observe(canvas)

window.journey = {
  getGrass:()=>grassMode.value,
  setGrass(mode){
    if(!Number.isInteger(mode)||!modes[mode])return
    grassMode.value=mode
    const select=document.querySelector('#grass')
    if(select)select.value=''+mode
    dirty=true
  },
  setView(view) {
    dissolveRemaining = 0
    dirty = true
    if(view==='harbor' && (s<880 || s>963))s=921
    if(view==='field' && state.view!=='flight' && (s<644 || s>866))s=735
    if(['harbor','islet'].includes(state.view)&&['coast','bridge','train','aerial','cab'].includes(view))s=startFor(view)
    if(state.view!=='flight' && ['coast','bridge','train','aerial','cab'].includes(view) && (s< -800 || s>355))s=startFor(view)
    useView(view)
  },
  setSpeed(speed) {
    if (!Number.isFinite(speed)) return
    state.speed = THREE.MathUtils.clamp(speed, 0.25, 3)
    publish()
  },
  setPaused(paused) {
    state.paused = Boolean(paused)
    dirty = true
    publish()
  },
  setAuto(auto) {
    state.auto = Boolean(auto)
    viewAge = 0
    if(state.auto && ['flight','free','stroll'].includes(state.view)) {
      useView('coast')
      if(s>355||s< -800)s=8
      dirty=true
    }
    publish()
  },
  compose(view,station=startFor(view),time=8,place=null) {
    if(!fixedFrame || !views.includes(view))return
    s=THREE.MathUtils.clamp(station,trackStart+32,trackEnd-32)
    age=time
    useView(view)
    if(view==='stroll')walkingTime=Math.max(0,time)
    if(place && view==='flight')flight.warp(place)
    cut=true
    draw(1)
  },
  setQuality,
  setSky(mode){state.sky=mode==="volume"?"volume":"painted";atmosphere.setSky(state.sky);dirty=true;publish()},
  setDusk(value){state.dusk=value?1:0;if(fixedFrame||reducedMotion)lightMix=state.dusk;dirty=true;publish()},
  setWind(value){state.wind=THREE.MathUtils.clamp(value,0,1.55);dirty=true;publish()},
  warp(place){if(state.view==='flight'){flight.warp(place);dirty=true}},
  photo,
  getState,
  getMetrics() {
    return {
      headS: s + (trainOffsets?.[0] ?? 0) + 9.6,
      time: age, eye:camera.position.toArray(),
      pixelRatio: renderer.getPixelRatio(),
      triangles: sceneTriangles,
      calls: sceneCalls,
      frames: renderedFrames,
    }
  },
}

if(state.view==='flight'){
  flight.enter()
  flight.warp('sea')
}
setQuality(state.quality)
window.journey.ready = atmosphere.ready.then(() => {
  performance.mark("scene")
  atmosphere.setSky(state.sky)
  draw(1)
  performance.mark("first-frame")
  last=performance.now()
  window.dispatchEvent(new Event('journeyready'))
  requestAnimationFrame(frame)
}).catch(e=>{
  console.error(e)
  window.dispatchEvent(new CustomEvent('journeyerror',{detail:{message:'未能载入场景资源，请重新打开离线文件。'}}))
  throw e
})
