// test helper (served by Vite): draws the controller on its own, big, for a screenshot
import * as THREE from 'three'
import { padModel } from '../src/ui/botroom/bot'
export function padShot() {
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(480, 320); r.domElement.id = 'padshot'
  r.domElement.style.cssText = 'position:fixed;left:20px;top:80px;z-index:99999'; document.body.appendChild(r.domElement)
  const sc = new THREE.Scene(); sc.background = new THREE.Color('#2a2350'); sc.add(new THREE.AmbientLight('#fff', 1.2)); const dl = new THREE.DirectionalLight('#fff', 2); dl.position.set(1, 2, 1.5); sc.add(dl)
  sc.add(padModel('#b026ff'))
  const cam = new THREE.PerspectiveCamera(35, 1.5, 0.01, 10); cam.position.set(0, 0.28, 0.32); cam.lookAt(0, 0, 0.01); r.render(sc, cam)
}
