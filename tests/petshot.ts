// test helper (served by Vite): one pet on its own, close up, animated, for screenshots (no account needed)
import * as THREE from 'three'
import { buildItem, CATALOG } from '../src/ui/botroom/scene'
let stop = () => {}
/** type = a pet item; cam = [x, y, z] camera, look = [x, y, z] target; feedAt = ms after start to feed it (or -1) */
export function petShot(type: string, cam: number[], look: number[], feedAt = -1, v?: number) {
  stop(); document.getElementById('petshot')?.remove()
  const r = new THREE.WebGLRenderer({ antialias: true }); r.setSize(640, 440); r.domElement.id = 'petshot'; r.shadowMap.enabled = true
  r.domElement.style.cssText = 'position:fixed;left:20px;top:20px;z-index:99999'; document.body.appendChild(r.domElement)
  const sc = new THREE.Scene(); sc.background = new THREE.Color('#2a2350')
  sc.add(new THREE.HemisphereLight('#e6ecff', '#3b2a4f', 1.1)); const dl = new THREE.DirectionalLight('#fff3e0', 1.8); dl.position.set(2, 4, 3); dl.castShadow = true; sc.add(dl)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.MeshStandardMaterial({ color: '#7a5538' })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; sc.add(floor)
  const b = buildItem({ id: 'p', type, x: 0, z: 0, rot: 0, color: CATALOG.find((c) => c.type === type)!.color, v }, '#8b5cf6', 'day')
  sc.add(b.group)
  const camera = new THREE.PerspectiveCamera(35, 640 / 440, 0.01, 30); camera.position.set(cam[0], cam[1], cam[2]); camera.lookAt(look[0], look[1], look[2])
  const t0 = performance.now(); let raf = 0, fed = false
  const tick = () => { raf = requestAnimationFrame(tick); const t = performance.now(); if (feedAt >= 0 && !fed && t - t0 > feedAt) { fed = true; b.state.feedUntil = t + (type === 'snake_tank' ? 12000 : 9000) } b.anim?.(t, false); r.render(sc, camera) }
  tick(); stop = () => cancelAnimationFrame(raf)
}
