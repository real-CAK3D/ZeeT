// The 3D Bot Room, built from code (no model files): a cutaway room like the 3D-PC project's, in ZeeT colors.
// Units are meters. The room is 12 x 12 with the floor at y = 0. Items sit at (x, z) and turn in quarter turns.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { RoomItem, RoomLayout } from '../../lib/brain/client'
import { padModel } from './bot'

export const HALF = 6
const H = 4.2 // wall height

export type Group = 'Basics' | 'Walls' | 'Decor' | 'Seats' | 'Tables' | 'Tech' | 'Fun' | 'Holiday'
export type Act = 'tv' | 'computer' | 'window' | 'sit' | 'plant' | 'read' | 'nap' | 'dance' | 'coffee' | 'snack' | 'game' | 'music' | 'guitar' | 'fish' | 'run' | 'sleep' | 'lamp' | 'console' | 'admire' | 'pet' | 'box' | 'stargaze' | 'paint' | 'feed' | 'look'
// seat = how high the seat is (the bot hops up and sits there); lift = stand on it (bed, treadmill)
// spot = where the bot goes to use it, relative to the item (before turning), what it does there, and how it sits / lies
export type Spot0 = { dx: number; dz: number; act: Act; face: number; seat?: number; lift?: number; lie?: boolean }
export type Catalog = { type: string; name: string; color: string; group: Group; wall?: boolean; spot?: Spot0; season?: SeasonKey }
/** holiday stuff is only in the shop around its holiday (once you own it, it's yours all year). Dates are MM-DD, and can wrap the new year. */
export type SeasonKey = 'xmas' | 'newyear' | 'lunar' | 'valentine' | 'stpat' | 'spring' | 'summer' | 'halloween' | 'fall'
export const SEASONS: Record<SeasonKey, { name: string; from: string; to: string }> = {
  xmas: { name: 'Christmas', from: '11-20', to: '01-06' },
  newyear: { name: 'New Year', from: '12-26', to: '01-07' },
  lunar: { name: 'Lunar New Year', from: '01-15', to: '02-25' },
  valentine: { name: 'Valentine’s Day', from: '02-01', to: '02-16' },
  stpat: { name: 'St. Patrick’s Day', from: '03-08', to: '03-18' },
  spring: { name: 'Spring', from: '03-15', to: '04-30' },
  summer: { name: 'Summer', from: '06-01', to: '08-31' },
  halloween: { name: 'Halloween', from: '10-01', to: '11-02' },
  fall: { name: 'Fall', from: '11-01', to: '11-30' },
}
const md = (d: Date) => String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
export function inSeason(k: SeasonKey, d = new Date()) { const { from, to } = SEASONS[k], t = md(d); return from <= to ? t >= from && t <= to : t >= from || t <= to }
/** "Back Oct 1" */
export function seasonBack(k: SeasonKey) { const [m, d] = SEASONS[k].from.split('-').map(Number); return new Date(2000, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) }
/** which holidays are on right now (for the bot to talk about) */
export const seasonsNow = (d = new Date()) => (Object.keys(SEASONS) as SeasonKey[]).filter((k) => inSeason(k, d))
const P = Math.PI
export const CATALOG: Catalog[] = [
  // the starter room (free)
  { type: 'door', name: 'Door', color: '#7a4b2a', group: 'Basics', wall: true },
  { type: 'window', name: 'Window', color: '#e9e4f5', group: 'Basics', wall: true, spot: { dx: 0, dz: 1.1, act: 'window', face: P } },
  { type: 'desk', name: 'Computer table', color: '#3b2a4f', group: 'Basics', spot: { dx: 0, dz: 1.05, act: 'computer', face: P } },
  { type: 'chair', name: 'Gaming chair', color: '#b026ff', group: 'Basics' },
  { type: 'couch', name: 'Couch', color: '#5b3f9e', group: 'Basics', spot: { dx: 0, dz: 0.15, act: 'tv', face: 0, seat: 0.72 } },
  { type: 'coffee_table', name: 'Coffee table', color: '#6b4a2f', group: 'Basics' },
  { type: 'tv', name: 'TV + stand', color: '#22192e', group: 'Basics' },
  { type: 'rug', name: 'Rug', color: '#2fd1c5', group: 'Basics' },
  { type: 'plant', name: 'Plant', color: '#2bb85a', group: 'Basics', spot: { dx: 0, dz: 0.8, act: 'plant', face: P } },
  { type: 'lamp', name: 'Floor lamp', color: '#ffd36e', group: 'Basics', spot: { dx: 0, dz: 0.6, act: 'lamp', face: P } },
  // wall stuff
  { type: 'poster', name: 'ZeeT poster', color: '#ff7a1a', group: 'Walls', wall: true },
  { type: 'poster_space', name: 'Space poster', color: '#3a6ee8', group: 'Walls', wall: true },
  { type: 'poster_game', name: 'Game poster', color: '#2bb85a', group: 'Walls', wall: true },
  { type: 'poster_music', name: 'Music poster', color: '#ff4fa3', group: 'Walls', wall: true },
  { type: 'wall_clock', name: 'Wall clock', color: '#f3f0ff', group: 'Walls', wall: true },
  { type: 'neon_sign', name: 'Neon sign', color: '#ff4fa3', group: 'Walls', wall: true },
  { type: 'string_lights', name: 'String lights', color: '#ffd36e', group: 'Walls', wall: true },
  // decor
  { type: 'cactus', name: 'Cactus', color: '#3fa45b', group: 'Decor' },
  { type: 'rug_round', name: 'Round rug', color: '#ff7a1a', group: 'Decor' },
  { type: 'lava_lamp', name: 'Lava lamp', color: '#ff4fa3', group: 'Decor', spot: { dx: 0, dz: 0.55, act: 'lamp', face: P } },
  { type: 'arc_lamp', name: 'Arc lamp', color: '#9ff7ff', group: 'Decor', spot: { dx: 0, dz: -0.6, act: 'lamp', face: 0 } },
  // seats
  { type: 'stool', name: 'Stool', color: '#ffd36e', group: 'Seats', spot: { dx: 0, dz: 0, act: 'sit', face: 0, seat: 0.7 } },
  { type: 'armchair', name: 'Armchair', color: '#2fd1c5', group: 'Seats', spot: { dx: 0, dz: 0.1, act: 'read', face: 0, seat: 0.7 } },
  { type: 'beanbag', name: 'Beanbag', color: '#ff4fa3', group: 'Seats', spot: { dx: 0, dz: 0, act: 'nap', face: 0, seat: 0.55 } },
  { type: 'bed', name: 'Bed', color: '#3a6ee8', group: 'Seats', spot: { dx: 0, dz: 0.55, act: 'nap', face: 0, lift: 0.86, lie: true } },
  // tables + shelves
  { type: 'side_table', name: 'Side table', color: '#6b4a2f', group: 'Tables' },
  { type: 'round_table', name: 'Round table', color: '#f3f0ff', group: 'Tables' },
  { type: 'bookshelf', name: 'Bookshelf', color: '#4a3420', group: 'Tables', spot: { dx: 0, dz: 0.9, act: 'read', face: P } },
  // tech
  { type: 'laptop_desk', name: 'Laptop desk', color: '#f3f0ff', group: 'Tech', spot: { dx: 0, dz: 0.95, act: 'computer', face: P } },
  { type: 'retro_pc', name: 'Retro PC', color: '#d9cfb4', group: 'Tech', spot: { dx: 0, dz: 1.0, act: 'computer', face: P } },
  { type: 'gaming_rig', name: 'Gaming rig', color: '#18141f', group: 'Tech', spot: { dx: 0, dz: 1.05, act: 'game', face: P } },
  { type: 'speaker', name: 'Speaker', color: '#18141f', group: 'Tech', spot: { dx: 0, dz: 1, act: 'dance', face: P } },
  { type: 'record_player', name: 'Record player', color: '#ff7a1a', group: 'Tech', spot: { dx: 0, dz: 0.9, act: 'music', face: P } },
  { type: 'game_console', name: 'ZeeT Station', color: '#f3f0ff', group: 'Tech' },
  // fun stuff the bot uses
  { type: 'coffee_maker', name: 'Coffee maker', color: '#6b4a2f', group: 'Fun', spot: { dx: 0, dz: 0.85, act: 'coffee', face: P } },
  { type: 'mini_fridge', name: 'Mini fridge', color: '#e8e6f0', group: 'Fun', spot: { dx: 0.1, dz: 1.1, act: 'snack', face: P } },
  { type: 'guitar', name: 'Guitar', color: '#d9542b', group: 'Fun', spot: { dx: 0, dz: 0.75, act: 'guitar', face: P } },
  { type: 'fish_tank', name: 'Fish tank', color: '#2a2234', group: 'Fun', spot: { dx: 0, dz: 0.95, act: 'fish', face: P } },
  { type: 'arcade', name: 'Arcade machine', color: '#b026ff', group: 'Fun', spot: { dx: 0, dz: 0.9, act: 'game', face: P } },
  { type: 'treadmill', name: 'Treadmill', color: '#2a2234', group: 'Fun', spot: { dx: 0, dz: 0.15, act: 'run', face: P, lift: 0.15 } },
  // v0.28: more stuff
  { type: 'fish_bowl', name: 'Fish bowl', color: '#6b4a2f', group: 'Fun', spot: { dx: 0, dz: 0.75, act: 'fish', face: P } },
  { type: 'reef_tank', name: 'Reef tank', color: '#1d2a3a', group: 'Fun', spot: { dx: 0, dz: 1.05, act: 'fish', face: P } },
  { type: 'jelly_tank', name: 'Jellyfish tank', color: '#18141f', group: 'Fun', spot: { dx: 0, dz: 0.85, act: 'fish', face: P } },
  { type: 'disco_ball', name: 'Disco ball', color: '#e8e6f0', group: 'Fun', spot: { dx: 0, dz: 0, act: 'dance', face: 0 } },
  { type: 'robo_cat', name: 'Robo cat', color: '#ff7a1a', group: 'Fun', spot: { dx: 0, dz: 0.8, act: 'pet', face: P } },
  { type: 'robo_dog', name: 'Robo dog', color: '#ffd36e', group: 'Fun', spot: { dx: 0, dz: 0.85, act: 'pet', face: P } },
  { type: 'snake_tank', name: 'Snake terrarium', color: '#4a3220', group: 'Fun', spot: { dx: 0, dz: 0.95, act: 'feed', face: P } },
  { type: 'chameleon_tank', name: 'Chameleon terrarium', color: '#2a2234', group: 'Fun', spot: { dx: 0, dz: 0.85, act: 'fish', face: P } },
  { type: 'bird_cage', name: 'Bird cage', color: '#d9b45a', group: 'Fun', spot: { dx: 0, dz: 0.75, act: 'feed', face: P } },
  { type: 'punching_bag', name: 'Punching bag', color: '#d9542b', group: 'Fun', spot: { dx: 0, dz: 0.85, act: 'box', face: P } },
  { type: 'telescope', name: 'Telescope', color: '#f3f0ff', group: 'Tech', spot: { dx: 0, dz: 0.75, act: 'stargaze', face: P } },
  { type: 'easel', name: 'Paint easel', color: '#c9a06b', group: 'Decor', spot: { dx: 0, dz: 0.85, act: 'paint', face: P } },
  { type: 'bonsai', name: 'Bonsai', color: '#3fa45b', group: 'Decor', spot: { dx: 0, dz: 0.7, act: 'plant', face: P } },
  { type: 'sunflower', name: 'Sunflowers', color: '#ffd36e', group: 'Decor', spot: { dx: 0, dz: 0.7, act: 'plant', face: P } },
  // holidays (only in the shop around the holiday)
  { type: 'christmas_tree', name: 'Christmas tree', color: '#1f8a4c', group: 'Holiday', season: 'xmas', spot: { dx: 0, dz: 1.2, act: 'admire', face: P } },
  { type: 'presents', name: 'Presents', color: '#e8324a', group: 'Holiday', season: 'xmas', spot: { dx: 0, dz: 0.8, act: 'admire', face: P } },
  { type: 'stocking', name: 'Stockings', color: '#e8324a', group: 'Holiday', season: 'xmas', wall: true },
  { type: 'xmas_lights', name: 'Holiday lights', color: '#ff3b3b', group: 'Holiday', season: 'xmas', wall: true },
  { type: 'snowman', name: 'Snowman', color: '#3a6ee8', group: 'Holiday', season: 'xmas', spot: { dx: 0, dz: 0.85, act: 'admire', face: P } },
  { type: 'ny_balloons', name: 'New Year balloons', color: '#ffd36e', group: 'Holiday', season: 'newyear', spot: { dx: 0, dz: 0.8, act: 'admire', face: P } },
  { type: 'ny_banner', name: 'New Year banner', color: '#ffd36e', group: 'Holiday', season: 'newyear', wall: true },
  { type: 'red_lanterns', name: 'Red lanterns', color: '#e8324a', group: 'Holiday', season: 'lunar', wall: true },
  { type: 'heart_balloons', name: 'Heart balloons', color: '#ff4fa3', group: 'Holiday', season: 'valentine', spot: { dx: 0, dz: 0.8, act: 'admire', face: P } },
  { type: 'rose_vase', name: 'Roses', color: '#e8324a', group: 'Holiday', season: 'valentine', spot: { dx: 0, dz: 0.7, act: 'plant', face: P } },
  { type: 'clover_pot', name: 'Lucky clover', color: '#2bb85a', group: 'Holiday', season: 'stpat', spot: { dx: 0, dz: 0.7, act: 'plant', face: P } },
  { type: 'egg_basket', name: 'Egg basket', color: '#c9a06b', group: 'Holiday', season: 'spring', spot: { dx: 0, dz: 0.75, act: 'admire', face: P } },
  { type: 'beach_chair', name: 'Beach chair', color: '#2fd1c5', group: 'Holiday', season: 'summer', spot: { dx: 0, dz: 0.1, act: 'sit', face: 0, seat: 0.45 } },
  { type: 'palm_tree', name: 'Palm tree', color: '#2bb85a', group: 'Holiday', season: 'summer', spot: { dx: 0, dz: 0.9, act: 'plant', face: P } },
  { type: 'pumpkin', name: 'Jack-o’-lantern', color: '#ff7a1a', group: 'Holiday', season: 'halloween', spot: { dx: 0, dz: 0.8, act: 'admire', face: P } },
  { type: 'ghost', name: 'Friendly ghost', color: '#f3f0ff', group: 'Holiday', season: 'halloween', spot: { dx: 0, dz: 0.9, act: 'admire', face: P } },
  { type: 'spider_web', name: 'Spider web', color: '#e8e6f0', group: 'Holiday', season: 'halloween', wall: true },
  { type: 'candy_bowl', name: 'Candy bowl', color: '#b026ff', group: 'Holiday', season: 'halloween', spot: { dx: 0, dz: 0.75, act: 'snack', face: P } },
  { type: 'fall_wreath', name: 'Fall wreath', color: '#d9542b', group: 'Holiday', season: 'fall', wall: true },
]
/** what time of day it is in the room (follows your clock; tests can set window.__zeetRoomHour) */
export type Phase = 'morning' | 'day' | 'evening' | 'night'
export const roomHour = () => { const o = (window as unknown as { __zeetRoomHour?: number }).__zeetRoomHour; return typeof o === 'number' ? o : new Date().getHours() }
export const phaseOf = (h: number): Phase => (h >= 5 && h < 11 ? 'morning' : h >= 11 && h < 17 ? 'day' : h >= 17 && h < 21 ? 'evening' : 'night')
export const cat = (t: string) => CATALOG.find((c) => c.type === t)

// The default room: door, window, computer table + computer, couch facing the TV with the coffee table between.
export const DEFAULT_LAYOUT: Required<RoomLayout> = {
  wall: '#3a2f52', floor: '#7a5538', accent: '#b026ff',
  items: [
    { id: 'door', type: 'door', x: 3.5, z: -HALF, rot: 0, color: '#7a4b2a' },
    { id: 'window', type: 'window', x: -HALF, z: -1, rot: 3, color: '#e9e4f5' },
    { id: 'desk', type: 'desk', x: -2.4, z: -5.35, rot: 0, color: '#3b2a4f' },
    { id: 'chair', type: 'chair', x: -2.4, z: -4.2, rot: 0, color: '#b026ff' },
    { id: 'tv', type: 'tv', x: 5.5, z: 1.5, rot: 1, color: '#22192e' },
    { id: 'coffee', type: 'coffee_table', x: 2.6, z: 1.5, rot: 1, color: '#6b4a2f' },
    { id: 'console', type: 'game_console', x: 5.5, z: 2.8, rot: 1, color: '#f3f0ff' },
    { id: 'couch', type: 'couch', x: 0, z: 1.5, rot: 3, color: '#5b3f9e' },
    { id: 'rug', type: 'rug', x: 2.6, z: 1.5, rot: 1, color: '#2fd1c5' },
    { id: 'plant', type: 'plant', x: -5.3, z: -5.3, rot: 0, color: '#2bb85a' },
    { id: 'lamp', type: 'lamp', x: -0.2, z: 3.6, rot: 0, color: '#ffd36e' },
  ],
}

/** A new room: the door, and 3 random basics in random spots and colors, so no two rooms start the same.
 *  Your bot notices it's empty and asks for more stuff. */
const STARTER: Record<string, { at: [number, number, number][]; colors: string[] }> = {
  window: { at: [[-HALF, -1, 3], [-HALF, 2.5, 3], [-1.5, -HALF, 0], [HALF, -2, 1]], colors: ['#e9e4f5', '#c9b8ff', '#f3f0ff'] },
  desk: { at: [[-2.4, -5.35, 0], [-5.35, 2.4, 3], [5.35, -3, 1]], colors: ['#3b2a4f', '#6b4a2f', '#22192e'] },
  chair: { at: [[-1.2, -3.8, 0], [-3.8, 1.2, 3], [1.5, 3.5, 2]], colors: ['#b026ff', '#2fd1c5', '#ff4fa3', '#ffd36e'] },
  couch: { at: [[0, 1.5, 3], [0, 4.6, 2], [-4.6, 0, 3]], colors: ['#5b3f9e', '#2fd1c5', '#ff7a1a', '#3a6ee8', '#2a2234'] },
  coffee_table: { at: [[2.4, 1.5, 1], [0, 2.8, 0], [-2.8, -1.5, 1]], colors: ['#6b4a2f', '#3b2a20', '#f3f0ff'] },
  tv: { at: [[5.5, 1.5, 1], [0, -5.5, 0], [-5.5, -2, 3]], colors: ['#22192e', '#6b4a2f', '#f3f0ff'] },
  rug: { at: [[1.5, 1.5, 1], [0, 0, 0], [-2, -2, 1]], colors: ['#2fd1c5', '#ff4fa3', '#b026ff', '#ffd36e'] },
  plant: { at: [[-5.3, -5.3, 0], [5.3, 5.3, 0], [-5.3, 5.3, 0], [5.3, -5.3, 0]], colors: ['#2bb85a', '#3fa45b', '#7ad16b'] },
  lamp: { at: [[-0.2, 3.6, 0], [4.8, -4.8, 0], [-4.8, 4.8, 0]], colors: ['#ffd36e', '#ff9f6e', '#9ff7ff', '#ff4fa3'] },
}
export function starterLayout(rand = Math.random): Required<RoomLayout> {
  const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)]
  const door = { id: 'door', type: 'door', x: pick([3.5, -3.5, 0.5]), z: -HALF, rot: 0, color: '#7a4b2a' }
  const items: RoomItem[] = [door]
  const types = Object.keys(STARTER).sort(() => rand() - 0.5).slice(0, 3)
  for (const type of types) {
    const S = STARTER[type]
    const tries = [...S.at].sort(() => rand() - 0.5)
    // don't pile things on top of each other (rugs can go under stuff)
    const at = tries.find(([x, z]) => type === 'rug' || items.every((o) => o.type === 'rug' || Math.hypot(o.x - x, o.z - z) > 2.2)) || tries[0]
    items.push(snapWall({ id: type, type, x: at[0], z: at[1], rot: at[2], color: pick(S.colors) }))
  }
  const walls = ['#3a2f52', '#2a2f4a', '#3f2a3a', '#2f3a3a', '#3a3a2f']
  return { wall: pick(walls), floor: pick(['#7a5538', '#5a4030', '#8a6a48', '#6b5a4a']), accent: pick(['#b026ff', '#2fd1c5', '#ff4fa3', '#ff7a1a', '#3a6ee8']), items }
}

/** wall things stick to the nearest wall and face into the room */
export function snapWall(it: RoomItem): RoomItem {
  if (!cat(it.type)?.wall) return { ...it, x: clamp(it.x, -HALF + 0.3, HALF - 0.3), z: clamp(it.z, -HALF + 0.3, HALF - 0.3) }
  const d = [HALF + it.z, HALF + it.x, HALF - it.x, HALF - it.z] // back, left, right, front
  const i = d.indexOf(Math.min(...d))
  if (i === 0) return { ...it, z: -HALF, x: clamp(it.x, -HALF + 1, HALF - 1), rot: 0 }
  if (i === 1) return { ...it, x: -HALF, z: clamp(it.z, -HALF + 1, HALF - 1), rot: 3 }
  if (i === 2) return { ...it, x: HALF, z: clamp(it.z, -HALF + 1, HALF - 1), rot: 1 }
  return { ...it, z: HALF, x: clamp(it.x, -HALF + 1, HALF - 1), rot: 2 }
}
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

// ---------------------------------------------------------------- builders
const std = (color: string, rough = 0.85, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, ...extra })
const shade = (hex: string, f: number) => '#' + new THREE.Color(hex).multiplyScalar(f).getHexString()
function rbox(g: THREE.Group, w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, r = 0.05) {
  const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.1, h / 2.1, d / 2.1)), m)
  mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true
  g.add(mesh); return mesh
}
function cyl(g: THREE.Group, r1: number, r2: number, h: number, m: THREE.Material, x: number, y: number, z: number, seg = 16) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), m)
  mesh.position.set(x, y, z); mesh.castShadow = true; g.add(mesh); return mesh
}
export function canvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h
  draw(cv.getContext('2d')!, w, h)
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t
}
/** screens get their own material so the bot can turn them on */
export type Screen = { mat: THREE.MeshBasicMaterial; kind: 'tv' | 'pc' | 'retro' | 'game'; off: string; idle?: THREE.Texture; mesh: THREE.Mesh }
/** anim runs every frame: on = the bot is using this thing right now */
/** what a thing is doing right now: the bot flips these (TV on, lamp on, record playing, fish fed...) */
export type ItemState = { on?: boolean; open?: boolean; playing?: boolean; feedUntil?: number; taken?: boolean; game?: number; since?: number }
export type Built = { group: THREE.Group; screens: Screen[]; state: ItemState; light?: THREE.PointLight; mouse?: THREE.Object3D; anim?: (t: number, on: boolean) => void
  sky?: THREE.MeshBasicMaterial; tv?: THREE.Mesh; grow?: THREE.Object3D; pad?: THREE.Object3D }
/** how high the top of each table is (the game console sits on one) */
export const TABLE_TOP: Record<string, number> = { coffee_table: 0.535, side_table: 0.65, round_table: 0.79 }
/** a spot right next to a TV, facing the same way (where the ZeeT Station goes) */
export function besideTv(tv: { x: number; z: number; rot: number }, side = 1) {
  const a = -tv.rot * (Math.PI / 2), dx = 1.3 * side
  const c = (v: number) => Math.max(-HALF + 0.35, Math.min(HALF - 0.35, Math.round(v * 10) / 10))
  return { x: c(tv.x + dx * Math.cos(a)), z: c(tv.z - dx * Math.sin(a)), rot: tv.rot }
}
export const LAMPS = ['lamp', 'arc_lamp', 'lava_lamp']
const glow = (color: string, extra: THREE.MeshBasicMaterialParameters = {}) => new THREE.MeshBasicMaterial({ color, ...extra })
function plane(g: THREE.Group | THREE.Object3D, w: number, h: number, m: THREE.Material, x: number, y: number, z: number) { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); p.position.set(x, y, z); g.add(p); return p }
function screen(out: Built, g: THREE.Group | THREE.Object3D, w: number, h: number, kind: Screen['kind'], off: string, x: number, y: number, z: number, idle?: THREE.Texture) {
  const mat = new THREE.MeshBasicMaterial({ color: idle ? '#ffffff' : off, map: idle || null }); const p = plane(g, w, h, mat, x, y, z); out.screens.push({ mat, kind, off, idle, mesh: p }); return p
}
function posterTex(c: string, accent: string, kind: string) {
  return canvasTex(160, 220, (x, w, h) => {
    if (kind === 'poster_space') {
      const gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#0b0820'); gr.addColorStop(1, shade(c, 0.6)); x.fillStyle = gr; x.fillRect(0, 0, w, h)
      x.fillStyle = '#fff'; for (let i = 0; i < 50; i++) x.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5)
      x.fillStyle = c; x.beginPath(); x.arc(w * 0.5, h * 0.42, 34, 0, P * 2); x.fill()
      x.strokeStyle = '#ffd36e'; x.lineWidth = 5; x.beginPath(); x.ellipse(w * 0.5, h * 0.42, 58, 14, -0.3, 0, P * 2); x.stroke()
      x.fillStyle = '#fff'; x.font = 'bold 26px sans-serif'; x.textAlign = 'center'; x.fillText('SPACE', w / 2, h * 0.86)
    } else if (kind === 'poster_game') {
      x.fillStyle = '#120c1f'; x.fillRect(0, 0, w, h)
      x.strokeStyle = c; x.globalAlpha = 0.5; x.lineWidth = 1; for (let i = 0; i < w; i += 16) { x.beginPath(); x.moveTo(i, h * 0.55); x.lineTo(w / 2 + (i - w / 2) * 3, h); x.stroke() }
      for (let j = 0; j < 6; j++) { x.beginPath(); x.moveTo(0, h * 0.55 + j * j * 4); x.lineTo(w, h * 0.55 + j * j * 4); x.stroke() }
      x.globalAlpha = 1; x.fillStyle = c
      const inv = ['00100000100', '00010001000', '00111111100', '01101110110', '11111111111', '10111111101', '10100000101', '00011011000']
      inv.forEach((row, r) => [...row].forEach((b, k) => { if (b === '1') x.fillRect(36 + k * 8, 28 + r * 8, 8, 8) }))
      x.fillStyle = '#fff'; x.font = 'bold 40px sans-serif'; x.textAlign = 'center'; x.fillText('GG', w / 2, h * 0.5)
    } else if (kind === 'poster_music') {
      const gr = x.createLinearGradient(0, 0, w, h); gr.addColorStop(0, c); gr.addColorStop(1, '#2a1550'); x.fillStyle = gr; x.fillRect(0, 0, w, h)
      x.fillStyle = '#111'; x.beginPath(); x.arc(w / 2, h * 0.4, 52, 0, P * 2); x.fill()
      x.strokeStyle = '#333'; x.lineWidth = 1; for (let r = 20; r < 52; r += 5) { x.beginPath(); x.arc(w / 2, h * 0.4, r, 0, P * 2); x.stroke() }
      x.fillStyle = accent; x.beginPath(); x.arc(w / 2, h * 0.4, 16, 0, P * 2); x.fill()
      x.fillStyle = '#fff'; x.font = 'bold 30px sans-serif'; x.textAlign = 'center'; x.fillText('VIBES', w / 2, h * 0.86)
    } else {
      const gr = x.createLinearGradient(0, 0, w, h); gr.addColorStop(0, c); gr.addColorStop(1, accent); x.fillStyle = gr; x.fillRect(0, 0, w, h)
      x.fillStyle = 'rgba(255,255,255,.9)'; x.font = 'bold 44px sans-serif'; x.textAlign = 'center'; x.fillText('ZeeT', w / 2, h * 0.62)
      x.beginPath(); x.arc(w / 2, h * 0.3, 28, 0, P * 2); x.fill()
    }
  })
}
function skyTex(phase: Phase) {
  return canvasTex(256, 192, (x, w, h) => {
    const top = { morning: '#7fb4ff', day: '#4aa3ff', evening: '#3b1d5e', night: '#120a2e' }[phase]
    const bot = { morning: '#ffc28a', day: '#bfe3ff', evening: '#ff8a5c', night: '#5a2a8a' }[phase]
    const gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, top); gr.addColorStop(1, bot); x.fillStyle = gr; x.fillRect(0, 0, w, h)
    if (phase === 'night') { x.fillStyle = '#fff'; for (let i = 0; i < 40; i++) x.fillRect(Math.random() * w, Math.random() * h * 0.7, 1.5, 1.5) }
    x.fillStyle = phase === 'night' ? '#ffe9b0' : phase === 'evening' ? '#ffb070' : '#fff6c9'
    x.beginPath(); x.arc(w * (phase === 'morning' ? 0.25 : 0.75), h * (phase === 'evening' ? 0.6 : phase === 'morning' ? 0.5 : 0.28), phase === 'night' ? 16 : 20, 0, P * 2); x.fill()
    if (phase === 'day' || phase === 'morning') { x.fillStyle = 'rgba(255,255,255,.85)'; for (const [cx, cy] of [[60, 40], [170, 60]]) for (let k = 0; k < 4; k++) { x.beginPath(); x.arc(cx + k * 14, cy + (k % 2) * 5, 13, 0, P * 2); x.fill() } }
    x.fillStyle = phase === 'night' ? '#1b1030' : phase === 'evening' ? '#2a1640' : '#4a5c80'
    for (let i = 0; i < 9; i++) { const bw = 18 + Math.random() * 20, bh = 25 + Math.random() * 60; x.fillRect(i * 30, h - bh, bw, bh) }
    if (phase !== 'day') { x.fillStyle = '#ffd36e'; for (let i = 0; i < 18; i++) x.fillRect(Math.random() * w, h - Math.random() * 50, 3, 3) }
  })
}

export function buildItem(it: RoomItem, accent: string, phase: Phase = 'night'): Built {
  const g = new THREE.Group()
  const c = it.color
  const out: Built = { group: g, screens: [], state: {} }
  const st = out.state
  const dark = std('#18141f', 0.5)
  switch (it.type) {
    case 'door': {
      rbox(g, 1.3, 2.6, 0.08, std(c, 0.6), 0, 1.3, 0.05, 0.02)
      rbox(g, 1.5, 2.75, 0.06, std(shade(c, 0.6), 0.6), 0, 1.37, 0.0, 0.02)
      for (const y of [0.75, 1.85]) rbox(g, 0.95, 0.75, 0.03, std(shade(c, 1.15), 0.6), 0, y, 0.1, 0.02)
      cyl(g, 0.05, 0.05, 0.08, std('#d8c27a', 0.3, { metalness: 0.8 }), 0.5, 1.25, 0.14).rotation.x = Math.PI / 2
      break
    }
    case 'window': {
      const frame = std(c, 0.5)
      for (const [w, h, x, y] of [[2.4, 0.12, 0, 2.95], [2.4, 0.12, 0, 1.25], [0.12, 1.8, -1.15, 2.1], [0.12, 1.8, 1.15, 2.1], [0.06, 1.7, 0, 2.1], [2.3, 0.05, 0, 2.1]] as const) rbox(g, w, h, 0.12, frame, x, y, 0.06, 0.02)
      rbox(g, 2.6, 0.08, 0.3, frame, 0, 1.18, 0.15, 0.02)
      const sky = skyTex(phase)
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.7), new THREE.MeshBasicMaterial({ map: sky }))
      glass.position.set(0, 2.1, 0.01); g.add(glass); out.sky = glass.material
      break
    }
    case 'desk': {
      const wood = std(c, 0.55)
      rbox(g, 2.4, 0.08, 1.0, wood, 0, 1.0, 0, 0.02)
      for (const sx of [-1, 1]) rbox(g, 0.08, 1.0, 0.9, wood, sx * 1.12, 0.5, 0, 0.02)
      rbox(g, 0.6, 0.7, 0.85, std(shade(c, 0.8), 0.55), 0.75, 0.55, 0, 0.03)
      // the computer: monitor, keyboard, tower with an accent light
      rbox(g, 1.1, 0.62, 0.05, dark, 0, 1.55, -0.25, 0.02)
      screen(out, g, 1.0, 0.54, 'pc', '#1a1424', 0, 1.55, -0.22)
      rbox(g, 0.08, 0.3, 0.08, dark, 0, 1.18, -0.28, 0.02); rbox(g, 0.35, 0.03, 0.2, dark, 0, 1.05, -0.28, 0.01)
      rbox(g, 0.7, 0.03, 0.22, std('#2a2234', 0.6), -0.05, 1.06, 0.12, 0.01)
      out.mouse = rbox(g, 0.12, 0.03, 0.17, std('#2a2234', 0.6), 0.5, 1.06, 0.12, 0.01)
      rbox(g, 0.25, 0.55, 0.5, dark, -0.8, 1.32, -0.15, 0.03)
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.45), new THREE.MeshBasicMaterial({ color: accent })); glow.position.set(-0.67, 1.32, 0.11); g.add(glow)
      break
    }
    case 'chair': {
      const m = std(c, 0.6)
      rbox(g, 0.65, 0.14, 0.62, m, 0, 0.62, 0, 0.06)
      rbox(g, 0.62, 0.95, 0.12, m, 0, 1.15, 0.3, 0.06).rotation.x = -0.12
      rbox(g, 0.5, 0.2, 0.12, std('#18141f', 0.6), 0, 1.5, 0.36, 0.05)
      cyl(g, 0.04, 0.04, 0.45, dark, 0, 0.35, 0)
      for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; const leg = rbox(g, 0.36, 0.04, 0.06, dark, Math.cos(a) * 0.17, 0.12, Math.sin(a) * 0.17, 0.02); leg.rotation.y = -a }
      break
    }
    case 'couch': {
      const fab = std(c, 1), cush = std(shade(c, 1.15), 1)
      const W = 3.2, D = 1.25
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(g, 0.05, 0.04, 0.12, std('#2a1a10', 0.5), sx * (W / 2 - 0.15), 0.06, sz * (D / 2 - 0.15), 8)
      rbox(g, W, 0.4, D, fab, 0, 0.32, 0, 0.06)
      rbox(g, W, 0.85, 0.3, fab, 0, 0.78, -D / 2 + 0.15, 0.08)
      for (const sx of [-1, 1]) rbox(g, 0.3, 0.65, D, fab, sx * (W / 2 - 0.15), 0.6, 0, 0.08)
      for (let i = 0; i < 3; i++) {
        const x = -0.87 + i * 0.87
        rbox(g, 0.84, 0.2, D - 0.38, cush, x, 0.6, 0.13, 0.08).rotation.z = (i - 1) * 0.01
        rbox(g, 0.82, 0.58, 0.2, cush, x, 0.95, -D / 2 + 0.38, 0.09).rotation.x = -0.18
      }
      rbox(g, 0.4, 0.4, 0.13, std(accent, 1), -1.05, 0.95, -0.15, 0.08).rotation.set(-0.3, 0.3, 0.15)
      rbox(g, 0.38, 0.38, 0.13, std('#2bb85a', 1), 1.05, 0.93, -0.15, 0.08).rotation.set(-0.3, -0.35, -0.2)
      break
    }
    case 'coffee_table': {
      const wood = std(c, 0.45)
      rbox(g, 1.6, 0.07, 0.8, wood, 0, 0.5, 0, 0.03)
      rbox(g, 1.4, 0.04, 0.65, std(shade(c, 0.8), 0.5), 0, 0.15, 0, 0.02)
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) rbox(g, 0.07, 0.5, 0.07, wood, sx * 0.72, 0.25, sz * 0.33, 0.02)
      // a mug on top
      cyl(g, 0.06, 0.05, 0.12, std('#f3f0ff', 0.4), 0.45, 0.6, 0.1, 12)
      break
    }
    case 'tv': {
      const wood = std(c, 0.55)
      rbox(g, 2.0, 0.55, 0.55, wood, 0, 0.3, 0, 0.03)
      for (const sx of [-0.5, 0.5]) rbox(g, 0.9, 0.4, 0.02, std(shade(c, 1.4), 0.5), sx, 0.3, 0.28, 0.01)
      rbox(g, 1.9, 1.08, 0.07, dark, 0, 1.25, -0.05, 0.02)
      out.tv = screen(out, g, 1.8, 0.98, 'tv', '#0d0a12', 0, 1.25, -0.01)
      rbox(g, 0.4, 0.04, 0.25, dark, 0, 0.6, -0.05, 0.01)
      const led = glow('#ff3b3b'); plane(g, 0.035, 0.035, led, 0.82, 0.745, -0.005)
      out.anim = () => led.color.set(st.on ? '#3bff6b' : '#ff3b3b')
      break
    }
    case 'rug': {
      const tex = canvasTex(256, 256, (x, w, h) => {
        x.fillStyle = c; x.fillRect(0, 0, w, h)
        x.strokeStyle = shade(c, 0.7); x.lineWidth = 10; x.strokeRect(14, 14, w - 28, h - 28)
        x.strokeStyle = accent; x.lineWidth = 5; x.strokeRect(34, 34, w - 68, h - 68)
      })
      const m = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 2.0), new THREE.MeshStandardMaterial({ map: tex, roughness: 1 }))
      m.rotation.x = -Math.PI / 2; m.position.y = 0.012; m.receiveShadow = true; g.add(m)
      break
    }
    case 'plant': {
      cyl(g, 0.28, 0.22, 0.5, std('#c96f4a', 0.8), 0, 0.25, 0)
      const leaf = std(c, 0.8)
      const gr = new THREE.Group(); gr.position.y = 0.5; g.add(gr); out.grow = gr
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2
        const l = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), leaf)
        l.scale.set(0.5, 1.4, 0.25); l.position.set(Math.cos(a) * 0.2, 0.35 + (i % 3) * 0.18, Math.sin(a) * 0.2)
        l.rotation.set(Math.sin(a) * 0.5, -a, Math.cos(a) * 0.5); l.castShadow = true; gr.add(l)
      }
      break
    }
    case 'lamp': {
      cyl(g, 0.2, 0.25, 0.05, dark, 0, 0.03, 0)
      cyl(g, 0.025, 0.025, 1.6, dark, 0, 0.82, 0, 8)
      const shadeM = std(c, 0.9, { emissive: new THREE.Color(c), emissiveIntensity: 0.6 })
      cyl(g, 0.2, 0.35, 0.4, shadeM, 0, 1.75, 0, 18)
      cyl(g, 0.01, 0.01, 0.25, dark, 0.12, 1.45, 0, 6) // the pull chain
      const light = new THREE.PointLight(c, 7, 6, 1.6); light.position.set(0, 1.6, 0); g.add(light); out.light = light
      let lv = 1
      out.anim = () => { lv += ((st.on ? 1 : 0) - lv) * 0.25; light.intensity = 7 * lv; shadeM.emissiveIntensity = 0.05 + 0.75 * lv }
      break
    }
    case 'bookshelf': {
      const wood = std(c, 0.6)
      rbox(g, 1.4, 2.2, 0.06, wood, 0, 1.1, -0.22, 0.01)
      for (const sx of [-1, 1]) rbox(g, 0.06, 2.2, 0.5, wood, sx * 0.67, 1.1, 0, 0.01)
      const cols = [accent, '#2fd1c5', '#ff4fa3', '#ffd36e', '#3a6ee8', '#2bb85a']
      for (let s = 0; s < 5; s++) {
        rbox(g, 1.3, 0.05, 0.48, wood, 0, 0.05 + s * 0.52, 0, 0.01)
        if (s === 4) break
        let x = -0.58
        while (x < 0.5) { const bw = 0.06 + Math.random() * 0.06, bh = 0.3 + Math.random() * 0.13; rbox(g, bw, bh, 0.32, std(cols[Math.floor(Math.random() * cols.length)], 0.8), x + bw / 2, 0.08 + s * 0.52 + bh / 2, 0.02, 0.01); x += bw + 0.01 }
      }
      break
    }
    case 'beanbag': {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.6, 20, 14), std(c, 1)); b.scale.set(1, 0.6, 1); b.position.y = 0.36; b.castShadow = true; g.add(b)
      const t = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 12), std(shade(c, 1.1), 1)); t.scale.set(1, 0.7, 0.6); t.position.set(0, 0.6, -0.3); g.add(t)
      break
    }
    case 'bed': {
      const wood = std('#3b2a20', 0.6)
      rbox(g, 1.6, 0.35, 2.3, wood, 0, 0.2, 0, 0.04)
      rbox(g, 1.6, 1.0, 0.1, wood, 0, 0.5, -1.15, 0.04)
      rbox(g, 1.5, 0.22, 2.1, std('#f1eef8', 1), 0, 0.47, 0.02, 0.08)
      rbox(g, 1.52, 0.12, 1.4, std(c, 1), 0, 0.6, 0.35, 0.06)
      rbox(g, 0.55, 0.15, 0.35, std('#ffffff', 1), -0.35, 0.65, -0.8, 0.07); rbox(g, 0.55, 0.15, 0.35, std('#ffffff', 1), 0.35, 0.65, -0.8, 0.07)
      break
    }
    case 'poster': case 'poster_space': case 'poster_game': case 'poster_music': {
      rbox(g, 0.98, 1.33, 0.03, std('#18141f', 0.5), 0, 2.3, 0.015, 0.01)
      plane(g, 0.9, 1.25, new THREE.MeshStandardMaterial({ map: posterTex(c, accent, it.type), roughness: 0.7 }), 0, 2.3, 0.035)
      break
    }
    case 'speaker': {
      rbox(g, 0.5, 1.1, 0.45, std(c, 0.5), 0, 0.55, 0, 0.04)
      const cones: THREE.Mesh[] = []
      for (const [y, r] of [[0.8, 0.14], [0.4, 0.2]] as const) { const s = cyl(g, r, r, 0.04, std('#3a3344', 0.4), 0, y, 0.23, 20); s.rotation.x = Math.PI / 2; cones.push(s) }
      const ringM = new THREE.MeshBasicMaterial({ color: accent })
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.015, 8, 30), ringM); ring.position.set(0, 0.4, 0.25); g.add(ring)
      const base = new THREE.Color(accent)
      out.anim = (t) => { const b = st.on ? Math.max(0, Math.sin(t / 120)) : 0; cones.forEach((k) => k.scale.set(1 + b * 0.12, 1, 1 + b * 0.12)); ring.scale.setScalar(1 + b * 0.1); ringM.color.copy(base).multiplyScalar(0.6 + b * 0.8) }
      break
    }
    case 'wall_clock': {
      const face = canvasTex(128, 128, (x, w) => {
        x.fillStyle = '#fbfaff'; x.beginPath(); x.arc(w / 2, w / 2, 62, 0, P * 2); x.fill()
        x.fillStyle = '#2a2234'; for (let i = 0; i < 12; i++) { const a = (i / 12) * P * 2; x.fillRect(w / 2 + Math.sin(a) * 50 - 2, w / 2 - Math.cos(a) * 50 - 5, 4, i % 3 ? 6 : 11) }
      })
      cyl(g, 0.42, 0.42, 0.07, std(c, 0.4), 0, 3.0, 0.04, 28).rotation.x = P / 2
      plane(g, 0.72, 0.72, new THREE.MeshBasicMaterial({ map: face, transparent: true }), 0, 3.0, 0.08)
      const hand = (len: number, wid: number, col: string) => { const p = new THREE.Group(); p.position.set(0, 3.0, 0.09); const m = new THREE.Mesh(new THREE.BoxGeometry(wid, len, 0.01), glow(col)); m.position.y = len / 2 - 0.03; p.add(m); g.add(p); return p }
      const hh = hand(0.2, 0.035, '#2a2234'), mh = hand(0.29, 0.025, '#2a2234'), sh = hand(0.31, 0.01, accent)
      out.anim = () => { const d = new Date(), H = roomHour() % 12 + d.getMinutes() / 60; hh.rotation.z = -(H / 12) * P * 2; mh.rotation.z = -(d.getMinutes() / 60) * P * 2; sh.rotation.z = -(d.getSeconds() / 60) * P * 2 }
      break
    }
    case 'neon_sign': {
      rbox(g, 1.9, 0.8, 0.04, std('#120c1f', 0.3, { transparent: true, opacity: 0.85 }), 0, 2.7, 0.02, 0.03)
      const txt = canvasTex(256, 96, (x, w, h) => { x.shadowColor = c; x.shadowBlur = 14; x.strokeStyle = c; x.lineWidth = 5; x.font = 'italic bold 58px sans-serif'; x.textAlign = 'center'; x.strokeText('vibes', w / 2, h * 0.68); x.fillStyle = '#fff'; x.shadowBlur = 0; x.globalAlpha = 0.7; x.fillText('vibes', w / 2, h * 0.68) })
      const m = new THREE.MeshBasicMaterial({ map: txt, transparent: true, depthWrite: false }); plane(g, 1.8, 0.68, m, 0, 2.7, 0.05)
      const l = new THREE.PointLight(c, 3, 4, 1.6); l.position.set(0, 2.7, 0.5); g.add(l)
      out.anim = (t) => { const f = Math.sin(t / 97) > 0.985 ? 0.35 : 1; m.opacity = f; l.intensity = 3 * f }
      break
    }
    case 'string_lights': case 'xmas_lights': {
      const xm = it.type === 'xmas_lights'
      const pts: THREE.Vector3[] = []
      for (let i = 0; i <= 16; i++) { const u = i / 16; pts.push(new THREE.Vector3(-2.2 + u * 4.4, 3.75 - Math.sin(u * P) * 0.35 - Math.abs(Math.sin(u * P * 2)) * 0.08, 0.08)) }
      const curve = new THREE.CatmullRomCurve3(pts)
      g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.012, 5), std('#1d1726', 0.6)))
      const mats = (xm ? [c, '#2bff6b', '#ffd36e', '#3a8bff'] : [c, accent, '#9ff7ff']).map((k) => glow(k))
      const nb = xm ? 20 : 14
      for (let i = 0; i < nb; i++) { const p = curve.getPoint((i + 0.5) / nb); const b = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), mats[i % mats.length]); b.scale.y = 1.4; b.position.set(p.x, p.y - 0.07, p.z); g.add(b) }
      const l = new THREE.PointLight(c, 2.5, 5, 1.6); l.position.set(0, 3.4, 0.6); g.add(l)
      const base = mats.map((m) => m.color.clone())
      out.anim = (t) => mats.forEach((m, k) => m.color.copy(base[k]).multiplyScalar(xm ? (Math.sin(t / 260 + k * 1.7) > 0 ? 1 : 0.25) : 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(t / 380 + k * 2.1))))
      break
    }
    case 'cactus': {
      cyl(g, 0.24, 0.19, 0.38, std('#c96f4a', 0.8), 0, 0.19, 0)
      cyl(g, 0.22, 0.22, 0.04, std('#5a3b22', 1), 0, 0.37, 0)
      const m = std(c, 0.7)
      const gr = new THREE.Group(); gr.position.y = 0.38; g.add(gr); out.grow = gr
      const cap = (r: number, l: number, x: number, y: number, z = 0) => { const k = new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 6, 12), m); k.position.set(x, y - 0.38, z); k.castShadow = true; gr.add(k); return k }
      cap(0.14, 0.7, 0, 0.85)
      cap(0.08, 0.22, -0.22, 0.95); cap(0.08, 0.12, -0.15, 0.8).rotation.z = P / 2
      cap(0.07, 0.18, 0.2, 1.05); cap(0.07, 0.1, 0.14, 0.92).rotation.z = P / 2
      const flower = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), std('#ff4fa3', 0.6)); flower.position.set(0, 1.33 - 0.38, 0); gr.add(flower)
      break
    }
    case 'rug_round': {
      const tex = canvasTex(256, 256, (x, w) => {
        for (let r = 0; r < 8; r++) { x.fillStyle = r % 2 ? shade(c, 0.75) : c; x.beginPath(); x.arc(w / 2, w / 2, 128 - r * 15, 0, P * 2); x.fill() }
        x.fillStyle = accent; x.beginPath(); x.arc(w / 2, w / 2, 14, 0, P * 2); x.fill()
      })
      const m = new THREE.Mesh(new THREE.CircleGeometry(1.3, 40), new THREE.MeshStandardMaterial({ map: tex, roughness: 1, transparent: true }))
      m.rotation.x = -P / 2; m.position.y = 0.014; m.receiveShadow = true; g.add(m)
      break
    }
    case 'lava_lamp': {
      const metal = std('#c9c4d6', 0.3, { metalness: 0.8 })
      cyl(g, 0.12, 0.22, 0.35, metal, 0, 0.175, 0)
      const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, 0.6, 20), new THREE.MeshStandardMaterial({ color: shade(c, 0.5), transparent: true, opacity: 0.45, emissive: new THREE.Color(c), emissiveIntensity: 0.4 }))
      glass.position.y = 0.65; g.add(glass)
      cyl(g, 0.05, 0.1, 0.14, metal, 0, 1.02, 0)
      const bm = glow(shade(c, 1.4)), blobs: THREE.Mesh[] = []
      for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.05 + i * 0.012, 12, 10), bm); g.add(b); blobs.push(b) }
      const l = new THREE.PointLight(c, 2.5, 4, 1.6); l.position.set(0, 0.7, 0); g.add(l)
      const gm = glass.material as THREE.MeshStandardMaterial
      out.anim = (t) => { l.intensity = st.on ? 2.5 : 0; gm.emissiveIntensity = st.on ? 0.4 : 0.02; blobs.forEach((b) => (b.visible = !!st.on)); blobs.forEach((b, i) => { const u = 0.5 + 0.5 * Math.sin(t / (1800 + i * 500) + i * 1.7); b.position.set(Math.sin(t / 900 + i) * 0.03, 0.42 + u * 0.45, Math.cos(t / 1100 + i) * 0.03); b.scale.y = 1 + 0.4 * Math.sin(t / 600 + i) }) }
      break
    }
    case 'arc_lamp': {
      const metal = std('#c9c4d6', 0.25, { metalness: 0.85 })
      cyl(g, 0.3, 0.32, 0.08, std('#2a2234', 0.4), 0, 0.04, 0, 24)
      const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0.08, 0), new THREE.Vector3(0, 2.9, 0.2), new THREE.Vector3(0, 2.2, 1.5))
      const arm = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.025, 8), metal); arm.castShadow = true; g.add(arm)
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.3, 24, 12, 0, P * 2, 0, P / 2), std('#2a2234', 0.4, { side: THREE.DoubleSide })); dome.position.set(0, 2.2, 1.5); g.add(dome)
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), glow(c)); bulb.position.set(0, 2.12, 1.5); g.add(bulb)
      const light = new THREE.PointLight(c, 7, 6, 1.6); light.position.set(0, 1.95, 1.5); g.add(light); out.light = light
      const bm = bulb.material as THREE.MeshBasicMaterial, on = new THREE.Color(c), off = new THREE.Color('#3a3344')
      cyl(g, 0.04, 0.04, 0.03, glow('#ff3b3b'), 0.18, 0.1, 0, 10) // foot switch
      let lv = 1
      out.anim = () => { lv += ((st.on ? 1 : 0) - lv) * 0.25; light.intensity = 7 * lv; bm.color.copy(off).lerp(on, lv) }
      break
    }
    case 'stool': {
      const m = std(c, 0.6)
      cyl(g, 0.3, 0.28, 0.1, m, 0, 0.62, 0, 24)
      for (let i = 0; i < 3; i++) { const a = (i / 3) * P * 2; const l = cyl(g, 0.03, 0.03, 0.62, std('#2a2234', 0.4), Math.cos(a) * 0.2, 0.3, Math.sin(a) * 0.2, 8); l.rotation.set(Math.sin(a) * 0.12, 0, -Math.cos(a) * 0.12) }
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.015, 6, 24), std('#2a2234', 0.4)); ring.rotation.x = P / 2; ring.position.y = 0.25; g.add(ring)
      break
    }
    case 'armchair': {
      const fab = std(c, 1), cush = std(shade(c, 1.15), 1)
      rbox(g, 1.3, 0.4, 1.1, fab, 0, 0.3, 0, 0.08)
      rbox(g, 1.3, 0.95, 0.28, fab, 0, 0.8, -0.42, 0.1)
      for (const sx of [-1, 1]) rbox(g, 0.24, 0.62, 1.1, fab, sx * 0.53, 0.6, 0, 0.1)
      rbox(g, 0.82, 0.2, 0.8, cush, 0, 0.58, 0.1, 0.08)
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(g, 0.04, 0.03, 0.12, std('#2a1a10', 0.5), sx * 0.5, 0.06, sz * 0.42, 8)
      rbox(g, 0.38, 0.38, 0.12, std(accent, 1), 0.25, 0.9, -0.2, 0.08).rotation.set(-0.3, -0.3, -0.15)
      break
    }
    case 'side_table': {
      const wood = std(c, 0.5)
      rbox(g, 0.65, 0.06, 0.65, wood, 0, 0.62, 0, 0.02)
      rbox(g, 0.58, 0.04, 0.58, wood, 0, 0.2, 0, 0.02)
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) rbox(g, 0.05, 0.62, 0.05, wood, sx * 0.28, 0.31, sz * 0.28, 0.01)
      cyl(g, 0.07, 0.1, 0.28, std(accent, 0.3), -0.1, 0.79, 0, 14)
      rbox(g, 0.2, 0.05, 0.14, std('#3a6ee8', 0.8), 0.15, 0.675, 0.1, 0.01); rbox(g, 0.18, 0.04, 0.13, std('#ffd36e', 0.8), 0.15, 0.72, 0.1, 0.01)
      break
    }
    case 'round_table': {
      const m = std(c, 0.35)
      cyl(g, 0.75, 0.75, 0.06, m, 0, 0.76, 0, 32)
      cyl(g, 0.06, 0.08, 0.72, std('#2a2234', 0.4), 0, 0.37, 0, 12)
      cyl(g, 0.35, 0.38, 0.04, std('#2a2234', 0.4), 0, 0.02, 0, 24)
      const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.2, 18, 10, 0, P * 2, P / 2, P / 2), std('#f3f0ff', 0.3, { side: THREE.DoubleSide })); bowl.position.y = 0.98; g.add(bowl)
      for (const [x, z, col] of [[-0.06, 0, '#ff4fa3'], [0.07, 0.04, '#ffd36e'], [0, -0.07, '#2bb85a']] as const) { const f = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), std(col, 0.5)); f.position.set(x, 0.86, z); g.add(f) }
      break
    }
    case 'laptop_desk': {
      const m = std(c, 0.4)
      rbox(g, 1.8, 0.06, 0.8, m, 0, 0.95, 0, 0.02)
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(g, 0.03, 0.025, 0.93, std('#c9c4d6', 0.3, { metalness: 0.7 }), sx * 0.82, 0.465, sz * 0.33, 8)
      const al = std('#c9c4d6', 0.3, { metalness: 0.6 })
      rbox(g, 0.62, 0.025, 0.42, al, 0, 0.995, 0.08, 0.01)
      const lid = new THREE.Group(); lid.position.set(0, 1.0, -0.13); lid.rotation.x = -0.25; g.add(lid)
      rbox(lid, 0.62, 0.4, 0.02, al, 0, 0.2, 0, 0.01)
      screen(out, lid, 0.56, 0.34, 'pc', '#1a1424', 0, 0.2, 0.012)
      cyl(g, 0.05, 0.04, 0.1, std('#ff4fa3', 0.5), 0.6, 1.03, -0.1, 12)
      const plantPot = cyl(g, 0.07, 0.06, 0.12, std('#f3f0ff', 0.6), -0.65, 1.04, -0.15, 12); plantPot.castShadow = true
      const lf = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), std('#2bb85a', 0.8)); lf.position.set(-0.65, 1.17, -0.15); g.add(lf)
      break
    }
    case 'retro_pc': {
      const wood = std('#6b4a2f', 0.6)
      rbox(g, 1.7, 0.07, 0.9, wood, 0, 0.95, 0, 0.02)
      for (const sx of [-1, 1]) rbox(g, 0.07, 0.95, 0.85, wood, sx * 0.8, 0.475, 0, 0.02)
      const beige = std(c, 0.7)
      rbox(g, 0.9, 0.16, 0.6, beige, 0, 1.06, -0.12, 0.02)
      rbox(g, 0.72, 0.62, 0.6, beige, 0, 1.47, -0.15, 0.05)
      rbox(g, 0.6, 0.48, 0.02, std('#2a2420', 0.5), 0, 1.47, 0.16, 0.02)
      screen(out, g, 0.54, 0.42, 'retro', '#0b1a10', 0, 1.47, 0.175)
      rbox(g, 0.75, 0.04, 0.24, beige, 0, 1.0, 0.25, 0.01)
      const led = glow('#2bff6b'); plane(g, 0.03, 0.03, led, 0.3, 1.06, 0.185)
      break
    }
    case 'gaming_rig': {
      const top = std('#18141f', 0.3)
      rbox(g, 2.6, 0.07, 1.0, top, 0, 1.0, 0, 0.02)
      for (const sx of [-1, 1]) { rbox(g, 0.12, 1.0, 0.12, std('#2a2234', 0.4), sx * 1.15, 0.5, 0.3, 0.02); rbox(g, 0.12, 1.0, 0.12, std('#2a2234', 0.4), sx * 1.15, 0.5, -0.3, 0.02) }
      const rgbM = glow(accent); const strip = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.02, 0.02), rgbM); strip.position.set(0, 0.96, 0.5); g.add(strip)
      for (const [x, ry, kind] of [[-0.55, 0.25, 'game'], [0.6, -0.3, 'pc']] as const) {
        const mon = new THREE.Group(); mon.position.set(x, 1.6, -0.25); mon.rotation.y = ry; g.add(mon)
        rbox(mon, 1.05, 0.62, 0.05, std('#0e0b14', 0.4), 0, 0, 0, 0.02)
        screen(out, mon, 0.98, 0.55, kind, '#120d1c', 0, 0, 0.03)
        rbox(g, 0.06, 0.45, 0.06, std('#0e0b14', 0.4), x, 1.22, -0.33, 0.02)
      }
      rbox(g, 0.85, 0.03, 0.28, std('#0e0b14', 0.4), -0.1, 1.05, 0.2, 0.01)
      const keys = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.22), rgbM); keys.rotation.x = -P / 2; keys.position.set(-0.1, 1.068, 0.2); g.add(keys)
      out.mouse = rbox(g, 0.12, 0.04, 0.18, std('#0e0b14', 0.4), 0.5, 1.055, 0.2, 0.02)
      // the tower, glass side with glowing fans
      rbox(g, 0.45, 0.95, 0.9, std(c, 0.3), 1.6, 0.475, 0, 0.03)
      const glassSide = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.8), new THREE.MeshStandardMaterial({ color: '#0d0a12', transparent: true, opacity: 0.55, roughness: 0.1 })); glassSide.rotation.y = -P / 2; glassSide.position.set(1.37, 0.5, 0); g.add(glassSide)
      const fans: THREE.Mesh[] = []
      for (const z of [-0.22, 0.22]) { const f = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.02, 6, 24), rgbM); f.rotation.y = P / 2; f.position.set(1.4, 0.68, z); g.add(f); fans.push(f) }
      const l = new THREE.PointLight(accent, 2, 4, 1.6); l.position.set(0, 0.8, 0.6); g.add(l)
      const base = new THREE.Color(accent)
      out.anim = (t) => { const hsl = { h: 0, s: 0, l: 0 }; base.getHSL(hsl); rgbM.color.setHSL((hsl.h + t / 9000) % 1, 0.9, 0.55); l.color.copy(rgbM.color); fans.forEach((f) => (f.rotation.x = t / 200)) }
      break
    }
    case 'record_player': {
      const wood = std(c, 0.55)
      rbox(g, 1.0, 0.75, 0.55, wood, 0, 0.375, 0, 0.03)
      for (let i = 0; i < 7; i++) rbox(g, 0.02, 0.5, 0.42, std(['#ff4fa3', '#3a6ee8', '#ffd36e', '#2bb85a', accent][i % 5], 0.8), -0.36 + i * 0.07, 0.33, 0.02, 0.005)
      rbox(g, 0.75, 0.12, 0.5, std('#2a1a10', 0.5), 0, 0.81, 0, 0.02)
      const plat = new THREE.Group(); plat.position.set(-0.08, 0.88, 0); g.add(plat)
      const disc = cyl(plat, 0.2, 0.2, 0.015, std('#0e0b14', 0.3), 0, 0, 0, 32)
      disc.castShadow = false
      const label = cyl(plat, 0.07, 0.07, 0.017, std(accent, 0.6), 0, 0.001, 0, 20); label.castShadow = false
      rbox(plat, 0.04, 0.02, 0.06, std('#fff', 0.6), 0.04, 0.012, 0, 0.005)
      const armP = new THREE.Group(); armP.position.set(0.26, 0.9, -0.16); g.add(armP)
      rbox(armP, 0.025, 0.02, 0.3, std('#c9c4d6', 0.3, { metalness: 0.8 }), 0, 0, 0.15, 0.008)
      cyl(g, 0.03, 0.03, 0.04, std('#c9c4d6', 0.3, { metalness: 0.8 }), 0.26, 0.89, -0.16, 10)
      // little music notes float up while it plays
      const noteTex = canvasTex(64, 64, (x) => { x.fillStyle = '#fff'; x.font = 'bold 50px sans-serif'; x.textAlign = 'center'; x.fillText('♪', 32, 50) })
      const notes: THREE.Sprite[] = []
      for (let i = 0; i < 4; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: noteTex, color: [accent, '#ffd36e', '#2fd1c5', '#ff4fa3'][i], transparent: true, depthWrite: false })); sp.scale.setScalar(0.2); g.add(sp); notes.push(sp) }
      let spin = 0, arm = 0
      out.anim = (t) => {
        const p = !!st.playing
        arm += ((p ? 1 : 0) - arm) * 0.08; armP.rotation.y = 0.15 - arm * 0.55
        if (p && arm > 0.9) spin += 0.06
        plat.rotation.y = -spin
        notes.forEach((n, i) => { const u = (t / 2200 + i / 4) % 1; n.visible = p; n.position.set(-0.1 + Math.sin(t / 500 + i * 2) * 0.25, 1.0 + u * 1.3, Math.cos(t / 700 + i) * 0.1); (n.material as THREE.SpriteMaterial).opacity = 1 - u })
      }
      break
    }
    case 'coffee_maker': {
      const wood = std(c, 0.55)
      rbox(g, 1.1, 0.9, 0.6, wood, 0, 0.45, 0, 0.03)
      rbox(g, 1.16, 0.05, 0.64, std('#f3f0ff', 0.3), 0, 0.92, 0, 0.01)
      for (const sx of [-0.27, 0.27]) rbox(g, 0.5, 0.75, 0.02, std(shade(c, 1.15), 0.55), sx, 0.45, 0.3, 0.02)
      const body = std('#1d1726', 0.35)
      rbox(g, 0.36, 0.5, 0.32, body, 0.15, 1.2, -0.06, 0.04)
      rbox(g, 0.36, 0.08, 0.36, body, 0.15, 0.98, -0.04, 0.02)
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.17, 18), new THREE.MeshStandardMaterial({ color: '#b9e6ff', transparent: true, opacity: 0.4, roughness: 0.05 })); pot.position.set(0.15, 1.1, 0.08); g.add(pot)
      const brew = cyl(g, 0.095, 0.1, 0.08, std('#3b2212', 0.4), 0.15, 1.06, 0.08, 18); brew.castShadow = false
      const lit = glow('#ff3b3b'); plane(g, 0.04, 0.04, lit, 0.28, 1.35, 0.105)
      // mugs on the counter
      for (const [x, col] of [[-0.25, accent], [-0.4, '#f3f0ff']] as const) { cyl(g, 0.06, 0.055, 0.12, std(col, 0.4), x, 1.0, 0.12, 14); const h = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.012, 6, 12), std(col, 0.4)); h.position.set(x + 0.065, 1.0, 0.12); g.add(h) }
      const steam: THREE.Mesh[] = []
      const sm = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.0, depthWrite: false })
      for (let i = 0; i < 4; i++) { const p = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), sm.clone()); g.add(p); steam.push(p) }
      out.anim = (t) => {
        const on = !!st.on
        lit.color.set(on ? '#3bff6b' : '#ff3b3b')
        steam.forEach((p, i) => { const u = ((t / 1400 + i / 4) % 1); p.position.set(0.15 + Math.sin(t / 300 + i) * 0.03, 1.48 + u * 0.5, -0.02); p.scale.setScalar(0.6 + u * 1.2); (p.material as THREE.MeshBasicMaterial).opacity = on ? 0.45 * (1 - u) : 0 })
        brew.scale.y = on ? 1 + 0.5 * (0.5 + 0.5 * Math.sin(t / 700)) : 1
      }
      break
    }
    case 'mini_fridge': {
      const m = std(c, 0.35)
      rbox(g, 0.75, 1.15, 0.7, m, 0, 0.6, 0, 0.05)
      const inner = std('#f3f0ff', 0.6)
      plane(g, 0.62, 1.0, glow('#e6f6ff'), 0, 0.6, 0.33)
      for (const y of [0.4, 0.75]) rbox(g, 0.6, 0.02, 0.5, inner, 0, y, 0.08, 0.005)
      for (const [x, y, col] of [[-0.18, 0.47, '#ff3b3b'], [-0.06, 0.47, '#2bb85a'], [0.08, 0.47, accent], [-0.1, 0.83, '#ffd36e'], [0.12, 0.81, '#3a6ee8']] as const) cyl(g, 0.045, 0.045, 0.13, std(col, 0.35, { metalness: 0.4 }), x, y + 0.01, 0.1, 12)
      const door = new THREE.Group(); door.position.set(0.37, 0, 0.36); g.add(door)
      rbox(door, 0.75, 1.13, 0.06, m, -0.375, 0.6, 0, 0.04)
      rbox(door, 0.04, 0.4, 0.05, std('#c9c4d6', 0.3, { metalness: 0.8 }), -0.68, 0.75, 0.05, 0.015)
      const sticker = canvasTex(64, 64, (x) => { x.fillStyle = accent; x.beginPath(); x.arc(32, 32, 28, 0, P * 2); x.fill(); x.fillStyle = '#fff'; x.font = 'bold 22px sans-serif'; x.textAlign = 'center'; x.fillText('Z', 32, 40) })
      plane(door, 0.2, 0.2, new THREE.MeshBasicMaterial({ map: sticker, transparent: true }), -0.3, 0.9, 0.035)
      let open = 0
      out.anim = () => { open += ((st.open ? 1 : 0) - open) * 0.08; door.rotation.y = -open * 1.7 }
      break
    }
    case 'guitar': {
      const stand = std('#1d1726', 0.4)
      for (const sx of [-1, 1]) { const l = rbox(g, 0.03, 0.55, 0.03, stand, sx * 0.14, 0.27, 0.05, 0.01); l.rotation.z = sx * 0.25 }
      rbox(g, 0.03, 0.7, 0.03, stand, 0, 0.55, -0.15, 0.01).rotation.x = 0.25
      const gt = new THREE.Group(); gt.position.set(0, 0.2, 0); gt.rotation.x = -0.18; g.add(gt)
      const wood = std(c, 0.35)
      const lower = new THREE.Mesh(new THREE.SphereGeometry(0.26, 24, 16), wood); lower.scale.set(1, 1, 0.35); lower.position.y = 0.3; gt.add(lower)
      const upper = new THREE.Mesh(new THREE.SphereGeometry(0.2, 24, 16), wood); upper.scale.set(1, 1, 0.35); upper.position.y = 0.62; gt.add(upper)
      const hole = new THREE.Mesh(new THREE.CircleGeometry(0.07, 20), glow('#120c06')); hole.position.set(0, 0.5, 0.095); gt.add(hole)
      rbox(gt, 0.07, 0.7, 0.04, std('#3b2212', 0.5), 0, 1.1, 0.03, 0.01)
      rbox(gt, 0.1, 0.16, 0.03, std('#1d1726', 0.5), 0, 1.5, 0.03, 0.01)
      gt.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true })
      out.anim = () => { gt.visible = !st.taken }
      break
    }
    case 'fish_tank': case 'reef_tank': {
      const reef = it.type === 'reef_tank'
      const W = reef ? 2.1 : 1.25, Hh = reef ? 0.85 : 0.7, D = reef ? 0.6 : 0.5, y0 = 0.8
      rbox(g, W + 0.1, 0.8, D + 0.1, std(c, 0.5), 0, 0.4, 0, 0.03)
      const water = new THREE.Mesh(new THREE.BoxGeometry(W - 0.04, Hh - 0.08, D - 0.04), new THREE.MeshBasicMaterial({ color: '#2fb6ff', transparent: true, opacity: 0.28, depthWrite: false })); water.position.y = y0 + (Hh - 0.08) / 2; g.add(water)
      const glassM = new THREE.MeshStandardMaterial({ color: '#d8f2ff', transparent: true, opacity: 0.15, roughness: 0.05, depthWrite: false })
      const glassBox = new THREE.Mesh(new THREE.BoxGeometry(W, Hh, D), glassM); glassBox.position.y = y0 + Hh / 2; g.add(glassBox)
      rbox(g, W + 0.04, 0.05, D + 0.04, std('#1d1726', 0.4), 0, y0 + Hh, 0, 0.01)
      rbox(g, W - 0.04, 0.06, D - 0.04, std('#e0c79a', 1), 0, y0 + 0.03, 0, 0.01)
      if (reef) {
        // coral: branchy, round brain coral, a sea fan
        for (const [x, z, col, kind] of [[-0.75, -0.1, '#ff6fa8', 0], [-0.45, 0.05, '#ffb347', 1], [0.1, -0.15, '#b026ff', 2], [0.55, -0.05, '#2fd1c5', 0], [0.8, 0.1, '#ff4fa3', 1]] as const) {
          if (kind === 0) for (let k = 0; k < 4; k++) { const b = cyl(g, 0.02, 0.035, 0.22 + k * 0.04, glow(col), x + (k - 1.5) * 0.04, y0 + 0.15 + k * 0.02, z, 6); b.rotation.z = (k - 1.5) * 0.3 }
          else if (kind === 1) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8), std(col, 0.9)); b.scale.y = 0.7; b.position.set(x, y0 + 0.12, z); g.add(b) }
          else { const fan = plane(g, 0.3, 0.32, glow(col, { side: THREE.DoubleSide, transparent: true, opacity: 0.85 }), x, y0 + 0.24, z); fan.rotation.y = 0.4 }
        }
      } else for (const [x, h] of [[-0.4, 0.4], [-0.32, 0.3], [0.42, 0.45]] as const) { const w = new THREE.Mesh(new THREE.ConeGeometry(0.04, h, 6), std('#2bb85a', 0.8)); w.position.set(x, y0 + 0.06 + h / 2, -0.1); g.add(w) }
      const fish: THREE.Group[] = []
      const fishCols = reef ? ['#ff7a1a', '#3a8bff', '#ffd36e', '#ff4fa3', '#2fd1c5', '#ffffff', accent] : ['#ff7a1a', '#ffd36e', accent, '#ff4fa3']
      for (const [i, col] of fishCols.map((a, k) => [k, a] as const)) {
        const f = new THREE.Group(); const b = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), glow(col)); b.scale.set(1.5, 1, 0.6); f.add(b)
        const tail = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.06, 4), glow(col)); tail.rotation.z = P / 2; tail.position.x = -0.08; f.add(tail); g.add(f); fish.push(f); f.userData.k = i
      }
      const bub = glow('#e6f6ff', { transparent: true, opacity: 0.7 }); const bubbles: THREE.Mesh[] = []
      for (let i = 0; i < 6; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.015, 6, 4), bub); g.add(b); bubbles.push(b) }
      const l = new THREE.PointLight('#5fd0ff', 2, 3, 1.6); l.position.set(0, y0 + 0.6, 0.4); g.add(l)
      // fish food: flakes drift down and the fish swim up to eat
      const flakeM = glow('#ffb347'); const flakes: THREE.Mesh[] = []
      for (let i = 0; i < 14; i++) { const fl = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.006, 0.022), flakeM); fl.visible = false; g.add(fl); flakes.push(fl) }
      const lerpV = new THREE.Vector3()
      out.anim = (t) => {
        const feed = (st.feedUntil || 0) - t, feeding = feed > 0, age = 9000 - feed
        flakes.forEach((fl, i) => { const u = Math.min(1, Math.max(0, (age - i * 120) / 6000)); fl.visible = feeding && age > i * 120; fl.position.set(0.15 + Math.sin(i * 2.4) * 0.18, y0 + Hh - 0.06 - u * (Hh - 0.15), Math.cos(i * 1.7) * 0.12); fl.rotation.y = t / 300 + i })
        fish.forEach((f, k) => {
          const s = t / (2200 + k * 400) + k * 1.6
          lerpV.set(Math.sin(s) * (W / 2 - 0.18), y0 + 0.2 + (k % 4) * 0.1 + Math.sin(s * 2.3) * 0.04, Math.cos(s * 0.7) * 0.12)
          if (feeding) { lerpV.set(0.15 + Math.sin(t / 300 + k * 1.5) * 0.15, y0 + Hh - 0.15 - (k % 2) * 0.06, Math.cos(t / 400 + k) * 0.1) }
          f.position.lerp(lerpV, feeding ? 0.04 : 0.1)
          f.rotation.y = feeding ? Math.sin(t / 200 + k) : Math.cos(s) > 0 ? 0 : P; f.children[1].rotation.y = Math.sin(t / (feeding ? 50 : 90)) * 0.5
        })
        bubbles.forEach((b, i) => { const u = (t / 2500 + i / 6) % 1; b.position.set(0.4 + Math.sin(t / 400 + i) * 0.02, y0 + 0.08 + u * (Hh - 0.15), 0.1) })
      }
      break
    }
    case 'game_console': {
      // the ZeeT Station: stands up next to the TV (white side panels, a dark core, a glowing stripe).
      // Its controller lives on the coffee table (the room moves it there) or sits in front of it.
      const body = std(c, 0.35), dk = std('#18141f', 0.4)
      rbox(g, 0.34, 0.03, 0.46, dk, 0, 0.015, 0, 0.01)
      rbox(g, 0.12, 0.62, 0.42, dk, 0, 0.34, 0, 0.02)
      for (const sx of [-1, 1]) { const pnl = rbox(g, 0.05, 0.66, 0.46, body, sx * 0.085, 0.36, 0, 0.025); pnl.rotation.z = sx * -0.04 }
      const strip = glow(accent); const sm = plane(g, 0.012, 0.5, strip, 0, 0.36, 0.212)
      sm.renderOrder = 1
      const led = glow('#3a6ee8'); plane(g, 0.03, 0.03, led, 0, 0.66, 0.205)
      const pad = new THREE.Group(); pad.position.set(0, 0.025, 0.45); pad.rotation.y = 0.35; g.add(pad); out.pad = pad
      pad.add(padModel(accent))
      out.anim = (t) => { pad.visible = !st.taken; led.color.set(st.on ? '#ffffff' : '#3a6ee8'); strip.color.set(accent).multiplyScalar(st.on ? 0.7 + 0.3 * Math.sin(t / 300) : 0.35) }
      break
    }
    case 'arcade': {
      const body = std(c, 0.45), dk = std('#120c1f', 0.4)
      rbox(g, 0.85, 1.05, 0.75, body, 0, 0.525, 0, 0.03)
      rbox(g, 0.85, 0.9, 0.5, body, 0, 1.5, -0.13, 0.03)
      rbox(g, 0.85, 0.3, 0.55, body, 0, 2.05, -0.1, 0.03)
      const marquee = canvasTex(128, 40, (x, w, h) => { x.fillStyle = '#120c1f'; x.fillRect(0, 0, w, h); x.fillStyle = accent; x.font = 'bold 24px sans-serif'; x.textAlign = 'center'; x.fillText('ZEET', w / 2, 29) })
      plane(g, 0.78, 0.24, new THREE.MeshBasicMaterial({ map: marquee }), 0, 2.05, 0.18)
      const panel = rbox(g, 0.85, 0.06, 0.35, dk, 0, 1.08, 0.24, 0.02); panel.rotation.x = 0.2
      const stick = cyl(g, 0.015, 0.015, 0.12, dk, -0.18, 1.17, 0.24, 8); stick.castShadow = false
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 10), std('#ff3b3b', 0.3)); ball.position.set(-0.18, 1.24, 0.24); g.add(ball)
      for (const [x, col] of [[0.08, '#ffd36e'], [0.18, '#2fd1c5'], [0.28, '#ff4fa3']] as const) { const bt = cyl(g, 0.03, 0.03, 0.03, glow(col), x, 1.13, 0.23, 12); bt.castShadow = false }
      const scr = new THREE.Group(); scr.position.set(0, 1.5, 0.13); scr.rotation.x = -0.12; g.add(scr)
      const attract = canvasTex(160, 120, (x, w, h) => { x.fillStyle = '#0b0716'; x.fillRect(0, 0, w, h); x.fillStyle = '#ffd36e'; x.font = 'bold 16px monospace'; x.textAlign = 'center'; x.fillText('INSERT COIN', w / 2, h / 2 + 6); x.fillStyle = accent; for (let i = 0; i < 5; i++) x.fillRect(30 + i * 22, 22, 12, 10) })
      screen(out, scr, 0.66, 0.5, 'game', '#0b0716', 0, 0, 0.0, attract)
      for (const sx of [-1, 1]) plane(g, 0.02, 1.9, glow(accent), sx * 0.43, 1.05, 0.38).rotation.y = sx * 0.0
      break
    }
    case 'treadmill': {
      const dk = std(c, 0.4)
      rbox(g, 0.9, 0.14, 1.9, dk, 0, 0.07, 0, 0.04)
      const beltTex = canvasTex(32, 128, (x, w, h) => { x.fillStyle = '#16121c'; x.fillRect(0, 0, w, h); x.fillStyle = '#2a2234'; for (let i = 0; i < h; i += 16) x.fillRect(0, i, w, 4) })
      beltTex.wrapT = THREE.RepeatWrapping; beltTex.repeat.set(1, 3)
      const belt = plane(g, 0.7, 1.7, new THREE.MeshStandardMaterial({ map: beltTex, roughness: 0.9 }), 0, 0.145, 0.05); belt.rotation.x = -P / 2
      for (const sx of [-1, 1]) { const u = rbox(g, 0.06, 1.25, 0.06, std('#c9c4d6', 0.3, { metalness: 0.7 }), sx * 0.4, 0.7, -0.85, 0.02); u.rotation.x = 0.18; rbox(g, 0.05, 0.05, 0.6, std('#c9c4d6', 0.3, { metalness: 0.7 }), sx * 0.4, 1.05, -0.55, 0.02) }
      rbox(g, 0.85, 0.32, 0.12, std('#18141f', 0.4), 0, 1.35, -0.92, 0.03).rotation.x = -0.4
      const disp = glow(accent); plane(g, 0.4, 0.14, disp, 0, 1.37, -0.85).rotation.x = -0.4
      out.anim = (t, on) => { if (on) beltTex.offset.y = (t / 900) % 1; disp.color.set(on ? '#2bff6b' : accent) }
      break
    }
    case 'fish_bowl': {
      // a little round bowl on a stand, a goldfish and its buddy
      const wood = std(c, 0.55)
      rbox(g, 0.6, 0.06, 0.6, wood, 0, 0.7, 0, 0.02)
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) rbox(g, 0.05, 0.7, 0.05, wood, sx * 0.25, 0.35, sz * 0.25, 0.01)
      const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.28, 24, 16), new THREE.MeshStandardMaterial({ color: '#d8f2ff', transparent: true, opacity: 0.2, roughness: 0.05, depthWrite: false })); bowl.position.y = 0.98; g.add(bowl)
      const water = new THREE.Mesh(new THREE.SphereGeometry(0.26, 24, 16, 0, P * 2, P * 0.35, P * 0.65), new THREE.MeshBasicMaterial({ color: '#2fb6ff', transparent: true, opacity: 0.3, depthWrite: false })); water.position.y = 0.98; g.add(water)
      cyl(g, 0.17, 0.17, 0.03, std('#e0c79a', 1), 0, 0.76, 0, 16)
      const fishes = ['#ff7a1a', '#ffd36e'].map((col) => { const f = new THREE.Group(); const b = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), glow(col)); b.scale.set(1.5, 1, 0.6); f.add(b); const tl = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.05, 4), glow(col)); tl.rotation.z = P / 2; tl.position.x = -0.07; f.add(tl); g.add(f); return f })
      out.anim = (t) => {
        const fed = (st.feedUntil || 0) > t
        fishes.forEach((f, k) => { const a = t / (fed ? 700 : 1600) + k * P; f.position.set(Math.cos(a) * 0.14, fed ? 1.08 : 0.92 + k * 0.06 + Math.sin(t / 700 + k) * 0.03, Math.sin(a) * 0.14); f.rotation.y = -a - P / 2 })
      }
      break
    }
    case 'jelly_tank': {
      // a tall round tank with glowing jellyfish drifting up and down
      cyl(g, 0.42, 0.45, 0.45, std(c, 0.4), 0, 0.225, 0, 24)
      cyl(g, 0.42, 0.42, 0.06, std(c, 0.4), 0, 2.1, 0, 24)
      const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 1.6, 28, 1, true), new THREE.MeshBasicMaterial({ color: '#2a3a8a', transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide })); glass.position.y = 1.27; g.add(glass)
      const jm = [glow('#ff8ad8', { transparent: true, opacity: 0.75 }), glow('#9ff7ff', { transparent: true, opacity: 0.75 }), glow(accent, { transparent: true, opacity: 0.75 })]
      const jellies = [0, 1, 2, 3].map((k) => {
        const j = new THREE.Group()
        j.add(new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 8, 0, P * 2, 0, P / 2), jm[k % 3]))
        for (let i = 0; i < 5; i++) { const a = (i / 5) * P * 2; const tn = cyl(j, 0.006, 0.003, 0.22, jm[k % 3], Math.cos(a) * 0.05, -0.12, Math.sin(a) * 0.05, 4); tn.castShadow = false }
        g.add(j); return j
      })
      const l = new THREE.PointLight('#8a7aff', 2.5, 4, 1.6); l.position.set(0, 1.3, 0.5); g.add(l)
      out.anim = (t) => jellies.forEach((j, k) => {
        const fed = (st.feedUntil || 0) > t, u = t / ((fed ? 1500 : 3000) + k * 700) + k * 1.9
        j.position.set(Math.sin(u) * 0.18, 1.2 + Math.sin(u * 1.3) * 0.5, Math.cos(u * 0.8) * 0.15)
        const pulse = 1 + 0.18 * Math.sin(t / 300 + k); j.scale.set(pulse, 2 - pulse, pulse)
      })
      break
    }
    case 'disco_ball': {
      // hangs from the ceiling and throws colored light around
      cyl(g, 0.01, 0.01, 0.6, std('#c9c4d6', 0.3, { metalness: 0.8 }), 0, H - 0.3, 0, 6)
      const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 2), new THREE.MeshStandardMaterial({ color: c, metalness: 1, roughness: 0.15, flatShading: true, emissive: new THREE.Color('#554466'), emissiveIntensity: 0.4 }))
      ball.position.y = H - 0.85; g.add(ball)
      const lights = ['#ff4fa3', '#2fd1c5', '#ffd36e', accent].map((k) => { const l = new THREE.PointLight(k, 3, 5, 1.6); g.add(l); return l })
      out.anim = (t) => { ball.rotation.y = t / 1500; lights.forEach((l, k) => { const a = t / 900 + (k / 4) * P * 2; l.position.set(Math.cos(a) * 2, 0.6 + (k % 2) * 0.8, Math.sin(a) * 2); l.intensity = 2.5 + 1.5 * Math.sin(t / 200 + k) }) }
      break
    }
    case 'robo_cat': {
      // its food bowl next to the bed: fills up when your bot feeds it, and empties as it eats
      const bowl = petBowl(g, 0.62, 0.15, '#ff8ad8', '#c98a4a')
      // a little robot cat in its bed: its tail wags, and it purrs when your bot pets it
      const bed = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.11, 10, 24), std('#5b3f9e', 1)); bed.rotation.x = P / 2; bed.position.y = 0.1; g.add(bed)
      cyl(g, 0.34, 0.34, 0.06, std('#7a5fbe', 1), 0, 0.05, 0, 24)
      const cushion = new THREE.Mesh(new THREE.SphereGeometry(0.3, 18, 8, 0, P * 2, 0, P / 2), std('#9b84d6', 1)); cushion.scale.y = 0.18; cushion.position.y = 0.075; g.add(cushion)
      const m = std(c, 0.4, { metalness: 0.3 }), dk = std('#2a2234', 0.4), cream = std('#f3e6d8', 0.5), pink = std('#ff9fc4', 0.5)
      const cat = new THREE.Group(); cat.position.y = 0.12; g.add(cat)
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.22, 8, 16), m); body.rotation.x = P / 2; body.position.set(0, 0.13, -0.02); body.castShadow = true; cat.add(body)
      const chest = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10), cream); chest.scale.set(1, 0.9, 0.7); chest.position.set(0, 0.12, 0.13); cat.add(chest)
      // stripes over the back, tucked paws
      for (let i = 0; i < 4; i++) { const sr = new THREE.Mesh(new THREE.TorusGeometry(0.133, 0.012, 6, 20, P), dk); sr.rotation.y = P / 2; sr.position.set(0, 0.13, -0.16 + i * 0.075); cat.add(sr) }
      for (const sx of [-1, 1]) { const pw = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), cream); pw.scale.set(1, 0.6, 1.4); pw.position.set(sx * 0.06, 0.03, 0.2); cat.add(pw) }
      const head = new THREE.Group(); head.position.set(0, 0.27, 0.2); cat.add(head)
      const hm = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 16), m); hm.scale.set(1.08, 0.95, 1); hm.castShadow = true; head.add(hm)
      const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 10), cream); muzzle.scale.set(1.2, 0.8, 0.8); muzzle.position.set(0, -0.04, 0.1); head.add(muzzle)
      const cnose = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 6), pink); cnose.scale.set(1.3, 0.8, 0.8); cnose.position.set(0, -0.015, 0.145); head.add(cnose)
      for (const sx of [-1, 1]) {
        const e = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.11, 4), m); e.position.set(sx * 0.075, 0.12, -0.01); e.rotation.set(0, P / 4, -sx * 0.28); head.add(e)
        const ei = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.07, 3), pink); ei.position.set(sx * 0.075, 0.11, 0.012); ei.rotation.z = -sx * 0.28; head.add(ei)
        for (let k = 0; k < 3; k++) { const w = cyl(head, 0.0025, 0.0015, 0.13, std('#f3f0ff', 0.4), sx * 0.11, -0.047 + k * 0.012, 0.11, 4); w.rotation.z = P / 2 + sx * (k - 1) * 0.18; w.rotation.y = -sx * 0.25; w.castShadow = false }
      }
      const eyes = [-1, 1].map((sx) => {
        const e = new THREE.Group(); e.position.set(sx * 0.052, 0.025, 0.112); head.add(e)
        e.add(new THREE.Mesh(new THREE.SphereGeometry(0.027, 12, 10), glow('#9ff7ff')))
        const pu = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.032, 0.004), glow('#07050c')); pu.position.z = 0.026; e.add(pu)
        return e
      })
      plane(head, 0.035, 0.012, glow('#ff8ad8'), 0, -0.06, 0.14)
      // collar with a little bell
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.014, 8, 24), std('#ff4fa3', 0.5)); collar.position.set(0, 0.2, 0.16); collar.rotation.x = P / 2 - 0.5; cat.add(collar)
      const bell = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), std('#ffd36e', 0.2, { metalness: 0.9 })); bell.position.set(0, 0.15, 0.24); cat.add(bell)
      // a bendy tail: 8 links that swish like a wave
      const tail = new THREE.Group(); tail.position.set(0, 0.12, -0.2); tail.rotation.x = -0.9; cat.add(tail)
      const links: THREE.Group[] = []
      let parent: THREE.Object3D = tail
      for (let i = 0; i < 8; i++) { const lg = new THREE.Group(); lg.position.y = i ? 0.045 : 0; parent.add(lg); const sg = new THREE.Mesh(new THREE.CapsuleGeometry(0.022 - i * 0.0012, 0.03, 4, 8), i === 7 ? cream : i % 2 ? dk : m); sg.position.y = 0.022; lg.add(sg); links.push(lg); parent = lg }
      out.anim = (t) => {
        const pet = !!st.on, eat = bowl.anim(t, st.feedUntil || 0, 9000)
        const tsp = pet ? 120 : eat ? 200 : 520, amp = pet || eat ? 0.32 : 0.16
        links.forEach((lg, i) => { lg.rotation.z = Math.sin(t / tsp - i * 0.5) * amp; lg.rotation.x = i ? 0.12 : 0 })
        bell.position.x = Math.sin(t / (pet ? 90 : 700)) * (pet ? 0.01 : 0.003)
        head.rotation.z = pet ? Math.sin(t / 400) * 0.15 : 0
        head.rotation.x = eat ? 0.55 + Math.max(0, Math.sin(t / 140)) * 0.2 : pet ? -0.3 + Math.sin(t / 150) * 0.05 : Math.sin(t / 2200) * 0.1
        head.rotation.y = eat ? 0.9 : pet ? 0 : Math.sin(t / 3100) * 0.5
        eyes.forEach((e) => e.scale.set(1, pet ? 0.25 : Math.sin(t / 2700) > 0.97 ? 0.1 : 1, 1))
        body.scale.setScalar(1 + (pet ? Math.sin(t / 90) * 0.015 : Math.sin(t / 900) * 0.02))
      }
      break
    }
    case 'robo_dog': {
      // a little robot pup: stands on 4 legs, wags, looks around, and bounces when your bot pets it
      const m = std(c, 0.4, { metalness: 0.3 }), dk = std('#2a2234', 0.4)
      const dog = new THREE.Group(); g.add(dog)
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.26, 6, 12), m); body.rotation.x = P / 2; body.position.y = 0.32; body.castShadow = true; dog.add(body)
      const spotM = std('#5a3a1e', 0.6), pinkM = std('#ff6f9a', 0.5)
      for (const [x, y, z, r] of [[0.08, 0.4, -0.05, 0.05], [-0.09, 0.37, 0.08, 0.04], [0.03, 0.44, 0.12, 0.035]]) { const sp = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), spotM); sp.scale.set(1, 0.3, 1); sp.position.set(x, y, z); dog.add(sp) }
      const legs = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([sx, sz]) => {
        const lg = new THREE.Group(); lg.position.set(sx * 0.08, 0.26, sz * 0.14); dog.add(lg)
        const th = new THREE.Mesh(new THREE.CapsuleGeometry(0.038, 0.08, 4, 10), m); th.position.y = -0.04; lg.add(th)
        cyl(lg, 0.03, 0.027, 0.13, dk, 0, -0.15, 0, 8)
        const paw = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 8), m); paw.scale.set(1, 0.55, 1.25); paw.position.set(0, -0.235, 0.015); lg.add(paw)
        for (const tx of [-0.018, 0, 0.018]) { const toe = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 4), dk); toe.position.set(tx, -0.24, 0.065); lg.add(toe) }
        return lg
      })
      const head = new THREE.Group(); head.position.set(0, 0.48, 0.22); dog.add(head)
      rbox(head, 0.22, 0.18, 0.2, m, 0, 0, 0, 0.06)
      rbox(head, 0.17, 0.09, 0.02, std('#07050c', 0.2), 0, 0.02, 0.1, 0.02)
      const eyes = [-1, 1].map((sx) => plane(head, 0.035, 0.035, glow('#9ff7ff'), sx * 0.04, 0.025, 0.112))
      for (const sx of [-1, 1]) { const brow = plane(head, 0.04, 0.008, glow('#9ff7ff'), sx * 0.04, 0.056, 0.112); brow.rotation.z = sx * 0.2 }
      rbox(head, 0.1, 0.07, 0.09, m, 0, -0.055, 0.11, 0.03)
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8), dk); nose.scale.set(1.3, 0.9, 0.9); nose.position.set(0, -0.03, 0.16); head.add(nose)
      const tongue = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.035, 4, 8), pinkM); tongue.scale.z = 0.4; tongue.position.set(0.01, -0.105, 0.14); head.add(tongue)
      // floppy ears that hinge at the top
      const ears = [-1, 1].map((sx) => { const ep = new THREE.Group(); ep.position.set(sx * 0.115, 0.07, -0.055); head.add(ep); const e = rbox(ep, 0.035, 0.14, 0.08, spotM, sx * 0.012, -0.065, 0, 0.02); e.castShadow = true; return ep })
      // collar + bone-shaped tag
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.015, 8, 24), std('#ff4fa3', 0.5)); collar.position.set(0, 0.42, 0.16); collar.rotation.x = P / 2 - 0.3; dog.add(collar)
      const gold = std('#ffd36e', 0.25, { metalness: 0.9 })
      const tag = new THREE.Group(); tag.position.set(0, 0.36, 0.23); dog.add(tag)
      rbox(tag, 0.05, 0.016, 0.008, gold, 0, 0, 0, 0.006)
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) { const kn = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 4), gold); kn.position.set(sx * 0.026, sy * 0.007, 0); tag.add(kn) }
      const tail = new THREE.Group(); tail.position.set(0, 0.38, -0.25); dog.add(tail)
      const bowl = petBowl(g, 0.5, 0.35, '#3a6ee8', '#8b5a2b')
      cyl(tail, 0.02, 0.015, 0.16, dk, 0, 0.07, -0.02, 6).rotation.x = -0.6
      const ttip = new THREE.Mesh(new THREE.SphereGeometry(0.017, 8, 6), m); ttip.position.set(0, 0.14, -0.065); tail.add(ttip)
      out.anim = (t) => {
        const pet = !!st.on, eat = bowl.anim(t, st.feedUntil || 0, 9000)
        tail.rotation.z = Math.sin(t / (pet || eat ? 70 : 260)) * (pet || eat ? 0.8 : 0.4)
        head.rotation.z = pet ? Math.sin(t / 300) * 0.25 : 0
        head.rotation.y = pet || eat ? 0 : Math.sin(t / 2600) * 0.6
        head.rotation.x = eat ? 0.75 + Math.max(0, Math.sin(t / 120)) * 0.15 : pet ? -0.25 : Math.sin(t / 1900) * 0.08
        dog.position.y = pet ? Math.abs(Math.sin(t / 160)) * 0.04 : 0
        ears.forEach((e, k) => (e.rotation.z = (k ? -1 : 1) * (pet ? 0.35 + Math.sin(t / 120) * 0.2 : 0.08 + Math.sin(t / 1300 + k) * 0.05)))
        // pants when it's happy (and now and then anyway)
        const pant = pet || eat || Math.sin(t / 5000) > 0.6
        tongue.visible = pant && !eat; tongue.scale.y = 1 + Math.sin(t / 110) * 0.25
        body.scale.y = 1 + (pant ? Math.sin(t / 110) * 0.025 : Math.sin(t / 1100) * 0.012)
        tag.rotation.x = Math.sin(t / (pet ? 100 : 900)) * (pet ? 0.4 : 0.08)
        legs.forEach((lg, k) => (lg.rotation.x = pet ? Math.sin(t / 160 + k * P) * 0.12 : 0))
        eyes.forEach((e) => e.scale.set(1, Math.sin(t / 3100) > 0.97 ? 0.1 : pet ? 0.4 : 1, 1))
      }
      break
    }
    case 'snake_tank': {
      // a long terrarium: sand with pebbles, a log along the back, a rock, a water dish, plants and a heat lamp.
      // The snake is one smooth tapered body (not a string of balls) with a scale pattern. It slides around the open
      // front part of the tank so it never goes through the log, flicks a forked tongue and swallows its mouse.
      const W = 1.3, Hh = 0.55, D = 0.55, y0 = 0.75, sand = y0 + 0.06
      rbox(g, W + 0.1, y0, D + 0.1, std(c, 0.6), 0, y0 / 2, 0, 0.03)
      const glassBox = new THREE.Mesh(new THREE.BoxGeometry(W, Hh, D), new THREE.MeshStandardMaterial({ color: '#d8f2ff', transparent: true, opacity: 0.14, roughness: 0.05, depthWrite: false })); glassBox.position.y = y0 + Hh / 2; g.add(glassBox)
      rbox(g, W + 0.04, 0.04, D + 0.04, std('#1d1726', 0.4), 0, y0 + Hh, 0, 0.01)
      for (let i = 0; i < 12; i++) { const wire = cyl(g, 0.003, 0.003, D, std('#3a3348', 0.4, { metalness: 0.6 }), -W / 2 + 0.05 + i * (W - 0.1) / 11, y0 + Hh + 0.022, 0, 4); wire.rotation.x = P / 2; wire.castShadow = false }
      rbox(g, W - 0.04, 0.06, D - 0.04, std('#d9b77a', 1), 0, y0 + 0.03, 0, 0.01)
      for (let i = 0; i < 26; i++) { const pb = new THREE.Mesh(new THREE.DodecahedronGeometry(0.01 + (i % 3) * 0.004, 0), std(['#b8955e', '#8f7a5a', '#cdb48a'][i % 3], 1)); pb.position.set(-W / 2 + 0.06 + (((i * 37) % 100) / 100) * (W - 0.12), sand + 0.003, -D / 2 + 0.05 + (((i * 53) % 100) / 100) * (D - 0.1)); g.add(pb) }
      // the log, laid along the back wall
      const bark = std('#6b4a2f', 0.95)
      const log = cyl(g, 0.045, 0.055, 0.85, bark, -0.05, sand + 0.05, -D / 2 + 0.08, 10); log.rotation.z = P / 2 - 0.08
      const knob = cyl(g, 0.025, 0.03, 0.14, bark, 0.15, sand + 0.11, -D / 2 + 0.08, 8); knob.rotation.z = -0.6
      for (const sx of [-1, 1]) { const end = new THREE.Mesh(new THREE.CircleGeometry(0.048, 12), std('#b88a5a', 0.9)); end.position.set(-0.05 + sx * 0.425, sand + 0.05 + sx * 0.034, -D / 2 + 0.08); end.rotation.y = sx * P / 2; g.add(end) }
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11, 1), std('#8b8a9b', 0.9, { flatShading: true })); rock.position.set(-0.5, sand + 0.04, -D / 2 + 0.1); rock.scale.y = 0.6; g.add(rock)
      cyl(g, 0.08, 0.07, 0.035, std('#3a6ee8', 0.3), 0.5, sand + 0.018, -D / 2 + 0.1, 16)
      cyl(g, 0.068, 0.068, 0.002, new THREE.MeshStandardMaterial({ color: '#7fd4ff', roughness: 0.05, transparent: true, opacity: 0.8 }), 0.5, sand + 0.03, -D / 2 + 0.1, 16)
      for (let i = 0; i < 3; i++) { const pl = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.14 + i * 0.03, 5), std('#3f8f45', 0.8)); pl.position.set(0.32 + i * 0.03, sand + 0.07, -D / 2 + 0.06); pl.rotation.z = (i - 1) * 0.3; g.add(pl) }
      const lampM = glow('#ff9a3c'); plane(g, 0.18, 0.18, lampM, -0.3, y0 + Hh - 0.005, 0).rotation.x = P / 2
      const l = new THREE.PointLight('#ffb070', 1.4, 2.4, 1.6); l.position.set(-0.3, y0 + Hh - 0.1, 0); g.add(l)
      // the snake
      const N = 46, top = new THREE.Color(c === '#4a3220' ? '#3fae4a' : accent), dark = top.clone().multiplyScalar(0.5), bellyC = new THREE.Color('#e8e59a')
      const rad = (i: number) => { const u = i / (N - 1); return u < 0.08 ? 0.03 + u * 0.18 : 0.044 * Math.pow(1 - (u - 0.08) / 0.92, 0.65) + 0.002 }
      const body = taperTube(N, 10, rad, (i, a) => {
        if (Math.cos(a) < -0.45) return bellyC
        const band = Math.sin(i * 0.9) > 0.55, dia = Math.abs(Math.sin(a * 2 + i * 0.45)) > 0.85
        return band || dia ? dark : top
      })
      g.add(body.mesh)
      const pts = Array.from({ length: N }, () => new THREE.Vector3())
      const head = new THREE.Group(); g.add(head)
      const skin = new THREE.MeshStandardMaterial({ color: top, roughness: 0.45 })
      const hm = new THREE.Mesh(new THREE.SphereGeometry(0.032, 16, 12), skin); hm.scale.set(1.5, 0.7, 0.98); head.add(hm)
      const snout = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 10), skin); snout.scale.set(1.2, 0.7, 1); snout.position.set(0.04, -0.004, 0); head.add(snout)
      const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8, 0, P * 2, P / 2, P / 2), new THREE.MeshStandardMaterial({ color: bellyC, roughness: 0.5 })); jaw.scale.set(1.6, 0.5, 1); jaw.position.y = -0.002; head.add(jaw)
      for (const sz of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.009, 10, 8), std('#ffd23c', 0.15)); eye.position.set(0.022, 0.012, sz * 0.026); head.add(eye)
        const slit = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.012, 0.002), std('#07050c', 0.2)); slit.position.set(0.025, 0.012, sz * 0.0335); head.add(slit)
        const nos = new THREE.Mesh(new THREE.SphereGeometry(0.0035, 6, 4), std('#07050c', 0.4)); nos.position.set(0.06, 0.006, sz * 0.008); head.add(nos)
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.004, 0.002), new THREE.MeshStandardMaterial({ color: dark })); stripe.position.set(0.005, 0.006, sz * 0.035); stripe.rotation.z = -0.15; head.add(stripe)
      }
      // forked tongue
      const tongue = new THREE.Group(); tongue.position.set(0.06, -0.005, 0); head.add(tongue)
      const tm = glow('#ff3b6b', { side: THREE.DoubleSide })
      const t0 = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.003, 0.004), tm); t0.position.x = 0.02; tongue.add(t0)
      for (const sz of [-1, 1]) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.003, 0.003), tm); f.position.set(0.047, 0, sz * 0.005); f.rotation.y = -sz * 0.5; tongue.add(f) }
      const prey = new THREE.Group(); g.add(prey); prey.visible = false
      const pbd = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), std('#b9b4c4', 0.8)); pbd.scale.set(1.4, 0.8, 0.8); prey.add(pbd)
      for (const sx of [-1, 1]) { const ea = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 4), std('#ffb3c8', 0.6)); ea.position.set(0.03, 0.025, sx * 0.015); prey.add(ea) }
      const ptail = cyl(prey, 0.003, 0.002, 0.06, std('#ffb3c8', 0.6), -0.07, -0.005, 0, 4); ptail.rotation.z = P / 2
      const preyAt = new THREE.Vector3(0.2, sand + 0.025, 0.1)
      const bulge = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), new THREE.MeshStandardMaterial({ color: dark, roughness: 0.45 })); bulge.visible = false; g.add(bulge)
      const off = new THREE.Vector3()
      // the path: a loop around the open front part of the tank (the log, rock and dish are along the back)
      const zMid = 0.07, zAmp = D / 2 - zMid - 0.07
      const at = (u: number, out3: THREE.Vector3) => out3.set(Math.sin(u) * (W / 2 - 0.16), 0, zMid + Math.sin(u * 2) * zAmp * 0.8 + Math.sin(u * 9) * 0.02)
      const v2 = new THREE.Vector3()
      out.anim = (t) => {
        // feeding: 0-1.2s the mouse drops in, then the snake glides over to it, gulps it at 4.5s, and a lump slides down
        const age = 12000 - ((st.feedUntil || 0) - t), feeding = age >= 0 && age < 12000, sp = 4200
        prey.visible = feeding && age < 4700
        if (prey.visible) { prey.position.set(preyAt.x, preyAt.y + Math.max(0, 1 - age / 1200) * (Hh - 0.15), preyAt.z); prey.scale.setScalar(age > 4300 ? Math.max(0.01, (4700 - age) / 400) : 1) }
        pts.forEach((p, i) => at(t / sp - i * 0.028, p))
        const reach = !feeding ? 0 : age < 1200 ? 0 : age < 4300 ? (age - 1200) / 3100 : age < 8000 ? 1 : Math.max(0, 1 - (age - 8000) / 2500)
        if (reach > 0) { off.subVectors(preyAt, pts[0]).multiplyScalar(reach * reach * (3 - 2 * reach)); off.y = 0; pts.forEach((p, i) => p.addScaledVector(off, Math.max(0, 1 - i / 22))) }
        // stay in the open part, lying on the sand (thicker parts sit higher); the head lifts a little and leads
        pts.forEach((p, i) => { p.x = Math.max(-W / 2 + 0.06, Math.min(W / 2 - 0.06, p.x)); p.z = Math.max(-D / 2 + 0.17, Math.min(D / 2 - 0.05, p.z)); p.y = sand + rad(i) * 0.85 })
        pts[0].y += 0.012; pts[1].y += 0.006
        body.update(pts)
        head.position.copy(pts[0])
        at(t / sp + 0.03, v2); if (reach > 0.95) v2.copy(preyAt)
        head.rotation.set(0, Math.atan2(-(v2.z - pts[0].z), v2.x - pts[0].x), 0)
        jaw.rotation.z = feeding && age > 4000 && age < 4800 ? -0.6 : 0
        bulge.visible = feeding && age > 4700 && age < 11000
        if (bulge.visible) { const k = Math.min(N - 4, Math.floor(2 + ((age - 4700) / 6300) * (N - 8))); bulge.position.copy(pts[k]); const bs = 1.05 - (k / N) * 0.5; bulge.scale.set(bs * 1.4, bs * 0.8, bs) ; bulge.rotation.y = Math.atan2(-(pts[k - 1].z - pts[k + 1].z), pts[k - 1].x - pts[k + 1].x) }
        tongue.visible = (t % 1700) < 300; tongue.scale.x = 0.5 + Math.abs(Math.sin(t / 25)) * 0.6
      }
      break
    }
    case 'chameleon_tank': {
      // a tall terrarium with a branch and leaves; the chameleon slowly changes color, rolls its eyes and zaps flies
      const W = 0.75, D = 0.6, Hh = 1.15, y0 = 0.5
      rbox(g, W + 0.08, y0, D + 0.08, std(c, 0.5), 0, y0 / 2, 0, 0.03)
      const glassBox = new THREE.Mesh(new THREE.BoxGeometry(W, Hh, D), new THREE.MeshStandardMaterial({ color: '#d8f2ff', transparent: true, opacity: 0.13, roughness: 0.05, depthWrite: false })); glassBox.position.y = y0 + Hh / 2; g.add(glassBox)
      rbox(g, W + 0.04, 0.05, D + 0.04, std('#1d1726', 0.4), 0, y0 + Hh, 0, 0.01)
      rbox(g, W - 0.04, 0.05, D - 0.04, std('#4a3220', 1), 0, y0 + 0.03, 0, 0.01)
      const br = cyl(g, 0.025, 0.035, 0.95, std('#6b4a2f', 0.9), 0, y0 + 0.55, -0.05, 8); br.rotation.z = 0.9
      const br2 = cyl(g, 0.015, 0.02, 0.45, std('#6b4a2f', 0.9), -0.12, y0 + 0.8, -0.14, 6); br2.rotation.z = -0.8
      for (let i = 0; i < 2; i++) { const vine = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.006, 4, 24, P), std('#2a8f3e', 0.8)); vine.position.set(-0.18 + i * 0.34, y0 + Hh - 0.03, -D / 2 + 0.05); vine.rotation.z = P + i * 0.3; g.add(vine) }
      for (let i = 0; i < 5; i++) { const lf = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 6), std(['#2bb85a', '#3fcf6a'][i % 2], 0.8)); lf.scale.set(1, 0.22, 0.5); lf.position.set(0.2 + (i % 2) * 0.06, y0 + 0.2 + i * 0.16, -0.2); lf.rotation.set(0.3, i, (i % 2 ? 1 : -1) * 0.6); g.add(lf) }
      for (let i = 0; i < 9; i++) { const lf = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), std(i % 2 ? '#2bb85a' : '#1f8f45', 0.8)); lf.scale.set(1, 0.25, 0.5); lf.position.set(-0.25 + (i % 3) * 0.06, y0 + 0.12 + i * 0.09, -0.18 + (i % 2) * 0.05); lf.rotation.z = (i % 2 ? 1 : -1) * 0.6; g.add(lf) }
      const skin = std('#3fae4a', 0.55)
      const cham = new THREE.Group(); cham.position.set(0.05, y0 + 0.62, -0.02); cham.rotation.z = 0.9 - P / 2 + 0.2; g.add(cham)
      const stripeM = std('#2a7a35', 0.5), lightM = std('#d8f27a', 0.5)
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.1, 18, 14), skin); body.scale.set(1.5, 0.95, 0.62); body.position.y = 0.06; body.castShadow = true; cham.add(body)
      // a ridge of little spikes down its back, and stripes down its sides
      for (let i = 0; i < 7; i++) { const sp = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.03, 4), skin); sp.position.set(-0.12 + i * 0.04, 0.155 - Math.abs(i - 3) * 0.006, 0); cham.add(sp) }
      for (const sz of [-1, 1]) for (let i = 0; i < 3; i++) { const sr = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), i === 1 ? lightM : stripeM); sr.scale.set(0.5, 1.4, 0.2); sr.position.set(-0.07 + i * 0.07, 0.06, sz * 0.06); sr.rotation.z = 0.2; cham.add(sr) }
      const head = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.16, 12), skin); head.rotation.z = -P / 2; head.position.set(0.19, 0.08, 0); cham.add(head)
      const crest = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.1, 8), skin); crest.position.set(0.15, 0.145, 0); crest.rotation.z = 0.7; cham.add(crest)
      const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.003, 4, 12, P * 0.6), stripeM); mouth.position.set(0.21, 0.06, 0); mouth.rotation.set(P / 2, 0, -0.3); cham.add(mouth)
      // a tight curled tail (two coils)
      const tail = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.018, 8, 22, P * 1.75), skin); tail.position.set(-0.2, -0.01, 0); tail.rotation.z = 0.4; cham.add(tail)
      const tailIn = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.011, 6, 16, P * 1.5), skin); tailIn.position.set(-0.2, -0.005, 0); tailIn.rotation.z = 2.2; cham.add(tailIn)
      // legs with two-toed feet gripping the branch
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const lg = cyl(cham, 0.012, 0.01, 0.09, skin, sx * 0.07, -0.01, sz * 0.05, 6); lg.rotation.x = sz * 0.3
        for (const tz of [-1, 1]) { const toe = new THREE.Mesh(new THREE.CapsuleGeometry(0.008, 0.02, 3, 6), skin); toe.position.set(sx * 0.07 + tz * 0.012, -0.06, sz * 0.065); toe.rotation.z = tz * 0.7; cham.add(toe) }
      }
      // turret eyes: a ring around a pinhole pupil
      const eyes = [-1, 1].map((sz) => {
        const e = new THREE.Group(); e.position.set(0.17, 0.1, sz * 0.05); cham.add(e)
        e.add(new THREE.Mesh(new THREE.SphereGeometry(0.032, 14, 10), skin))
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.004, 6, 14), lightM); ring.position.set(0.026, 0, sz * 0.012); ring.rotation.y = P / 2 - sz * 0.4; e.add(ring)
        const pu = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 6), std('#111', 0.3)); pu.position.set(0.03, 0, sz * 0.014); e.add(pu)
        return e
      })
      const tongue = cyl(cham, 0.008, 0.008, 1, glow('#ff6fa8'), 0, 0, 0, 6); tongue.rotation.z = -P / 2; tongue.visible = false
      const tball = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), glow('#ff6fa8')); tball.visible = false; cham.add(tball)
      // a fly with buzzing wings
      const fly = new THREE.Group(); g.add(fly)
      fly.add(new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 4), std('#1d1726', 0.4)))
      const fw = [-1, 1].map((sx) => { const w = new THREE.Mesh(new THREE.CircleGeometry(0.012, 8), new THREE.MeshBasicMaterial({ color: '#e8f4ff', transparent: true, opacity: 0.6, side: THREE.DoubleSide })); w.position.set(0, 0.008, sx * 0.01); fly.add(w); return w })
      const hsl = new THREE.Color(), base = new THREE.Color(accent)
      out.anim = (t) => {
        const fed = (st.feedUntil || 0) > t
        // color drifts between green and your accent, faster when it's excited
        const u = (Math.sin(t / (fed ? 900 : 6000)) + 1) / 2
        hsl.set('#3fae4a').lerp(base, u); skin.color.copy(hsl); stripeM.color.copy(hsl).multiplyScalar(0.6)
        body.scale.y = 0.95 + Math.sin(t / 1600) * 0.03
        fw.forEach((w, k) => (w.rotation.x = (k ? 1 : -1) * (0.6 + Math.sin(t / 15) * 0.6)))
        eyes.forEach((e, k) => { e.rotation.y = Math.sin(t / (700 + k * 400) + k * 2) * 0.9; e.rotation.z = Math.cos(t / (900 + k * 300)) * 0.5 })
        cham.position.y = y0 + 0.62 + Math.sin(t / 1400) * 0.01
        const zap = (t % (fed ? 1800 : 7000)) / 300
        fly.visible = zap > 1.4
        fly.position.set(0.15 + Math.sin(t / 500) * 0.15, y0 + 0.85 + Math.sin(t / 380) * 0.1, Math.cos(t / 450) * 0.15)
        tongue.visible = tball.visible = zap < 1; const len = Math.sin(Math.min(1, zap) * P) * 0.3
        tongue.scale.y = Math.max(0.001, len); tongue.position.set(0.26 + len / 2, 0.08, 0); tball.position.set(0.26 + len, 0.08, 0)
      }
      break
    }
    case 'bird_cage': {
      // a domed cage on a stand; the little bird hops between perches, bobs its head and flaps
      const metal = std(c, 0.3, { metalness: 0.7 })
      cyl(g, 0.22, 0.25, 0.04, metal, 0, 0.02, 0, 18)
      cyl(g, 0.02, 0.02, 1.05, metal, 0, 0.55, 0, 8)
      const yb = 1.08, R = 0.28, Hc = 0.5
      cyl(g, R + 0.02, R + 0.02, 0.05, std('#2a2234', 0.5), 0, yb, 0, 24)
      for (let i = 0; i < 18; i++) { const a = (i / 18) * P * 2; const bar = cyl(g, 0.005, 0.005, Hc, metal, Math.cos(a) * R, yb + Hc / 2, Math.sin(a) * R, 4); bar.castShadow = false }
      for (const y of [yb + 0.02, yb + Hc]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(R, 0.008, 6, 32), metal); ring.rotation.x = P / 2; ring.position.y = y; g.add(ring) }
      for (let i = 0; i < 4; i++) { const arc = new THREE.Mesh(new THREE.TorusGeometry(R, 0.006, 6, 24, P), metal); arc.position.y = yb + Hc; arc.rotation.y = (i / 4) * P; g.add(arc) }
      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.008, 6, 14), metal); hook.position.y = yb + Hc + R + 0.03; g.add(hook)
      const perches = [[-0.12, yb + 0.18], [0.1, yb + 0.3]] as const
      for (const [x, y] of perches) { const pr = cyl(g, 0.01, 0.01, R * 1.6, std('#8b5a2b', 0.8), x, y, 0, 6); pr.rotation.x = P / 2 }
      cyl(g, R - 0.01, R - 0.01, 0.005, std('#e9dcc0', 1), 0, yb + 0.028, 0, 24)
      rbox(g, 0.12, 0.16, 0.006, std(c, 0.3, { metalness: 0.7, transparent: true, opacity: 0.5 }), 0, yb + 0.12, R - 0.005, 0.003)
      // a swing from the dome, a mirror with a bell, a water cup
      const swing = new THREE.Group(); swing.position.set(0, yb + Hc + 0.05, -0.08); g.add(swing)
      for (const sz of [-1, 1]) cyl(swing, 0.002, 0.002, 0.24, metal, 0, -0.12, sz * 0.05, 4)
      const sbar = cyl(swing, 0.007, 0.007, 0.11, std('#ff7a1a', 0.6), 0, -0.24, 0, 6); sbar.rotation.x = P / 2
      const mirror = new THREE.Group(); mirror.position.set(-0.2, yb + 0.33, 0.1); mirror.rotation.y = 0.9; g.add(mirror)
      cyl(mirror, 0.04, 0.04, 0.008, std('#ff4fa3', 0.5), 0, 0, 0, 16).rotation.x = P / 2
      cyl(mirror, 0.033, 0.033, 0.01, std('#cfe8ff', 0.12, { metalness: 0.25, emissive: new THREE.Color('#5a7a9a'), emissiveIntensity: 0.4 }), 0, 0, 0.002, 16).rotation.x = P / 2
      const bellB = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8, 0, P * 2, 0, P * 0.6), std('#ffd36e', 0.2, { metalness: 0.9, side: THREE.DoubleSide })); bellB.position.y = -0.06; mirror.add(bellB)
      cyl(g, 0.035, 0.03, 0.05, std('#7fd4ff', 0.2, { transparent: true, opacity: 0.7 }), R - 0.05, yb + 0.25, -0.08, 12)
      const dish = new THREE.Group(); dish.position.set(0.05, yb + 0.03, 0.12); g.add(dish)
      const dm = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.05, 0.03, 16, 1, true), std('#e9e4f5', 0.4, { side: THREE.DoubleSide })); dish.add(dm)
      cyl(dish, 0.05, 0.05, 0.005, std('#e9e4f5', 0.4), 0, -0.013, 0, 16)
      const seedPile = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 6, 0, P * 2, 0, P / 2), std('#d9b45a', 1)); seedPile.scale.y = 0.35; seedPile.position.y = -0.01; dish.add(seedPile)
      const feather = std(accent, 0.6), bellyM = std('#ffd36e', 0.6), wingTip = std('#' + new THREE.Color(accent).multiplyScalar(0.55).getHexString(), 0.6), cheek = std('#ff8a5c', 0.6), legM = std('#ff9a3c', 0.5)
      const bird = new THREE.Group(); g.add(bird)
      const bd = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), feather); bd.scale.set(0.85, 1, 1.25); bd.position.y = 0.05; bird.add(bd)
      const bl = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), bellyM); bl.position.set(0, 0.04, 0.025); bird.add(bl)
      const hd = new THREE.Group(); hd.position.set(0, 0.11, 0.035); bird.add(hd)
      hd.add(new THREE.Mesh(new THREE.SphereGeometry(0.033, 12, 10), feather))
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.03, 6), std('#ff9a3c', 0.5)); beak.rotation.x = P / 2; beak.position.set(0, -0.004, 0.038); hd.add(beak)
      const beakLo = new THREE.Mesh(new THREE.ConeGeometry(0.008, 0.018, 6), std('#e07a20', 0.5)); beakLo.rotation.x = P / 2 + 0.25; beakLo.position.set(0, -0.012, 0.034); hd.add(beakLo)
      for (let k = 0; k < 3; k++) { const cr = new THREE.Mesh(new THREE.ConeGeometry(0.007, 0.04 - k * 0.006, 5), feather); cr.position.set(0, 0.035, -0.008 - k * 0.01); cr.rotation.x = -0.5 - k * 0.25; hd.add(cr) }
      for (const sx of [-1, 1]) {
        const e = new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 6), std('#111', 0.2)); e.position.set(sx * 0.022, 0.008, 0.024); hd.add(e)
        const sh = new THREE.Mesh(new THREE.SphereGeometry(0.0025, 4, 4), glow('#ffffff')); sh.position.set(sx * 0.025, 0.012, 0.03); hd.add(sh)
        const ck = new THREE.Mesh(new THREE.SphereGeometry(0.01, 8, 6), cheek); ck.scale.set(0.3, 1, 1); ck.position.set(sx * 0.03, -0.006, 0.012); hd.add(ck)
      }
      // layered wings: a covert feather + 3 long flight feathers
      const wings = [-1, 1].map((sx) => {
        const w = new THREE.Group(); w.position.set(sx * 0.042, 0.075, 0); bird.add(w)
        const wm = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), feather); wm.scale.set(0.25, 0.7, 1.1); wm.position.set(0, -0.015, -0.01); w.add(wm)
        for (let k = 0; k < 3; k++) { const fth = new THREE.Mesh(new THREE.CapsuleGeometry(0.008, 0.05 - k * 0.008, 3, 6), wingTip); fth.rotation.x = P / 2 + 0.35; fth.position.set(sx * 0.004, -0.03 - k * 0.006, -0.045 + k * 0.012); w.add(fth) }
        return w
      })
      // a fanned tail and little feet
      for (let k = -2; k <= 2; k++) { const tf = new THREE.Mesh(new THREE.CapsuleGeometry(0.008, 0.06, 3, 6), k % 2 ? wingTip : feather); tf.position.set(k * 0.008, 0.03, -0.085); tf.rotation.set(-P / 2 + 0.6, 0, k * 0.18); bird.add(tf) }
      for (const sx of [-1, 1]) { cyl(bird, 0.003, 0.003, 0.02, legM, sx * 0.015, 0.012, 0, 4); for (const tz of [-1, 0, 1]) { const toe = cyl(bird, 0.0025, 0.002, 0.018, legM, sx * 0.015 + tz * 0.004, 0.002, 0.008, 4); toe.rotation.x = P / 2 - 0.3; toe.rotation.z = tz * 0.4 } }
      out.anim = (t) => {
        const age = 9000 - ((st.feedUntil || 0) - t), fed = age >= 0 && age < 9000
        seedPile.visible = fed; if (fed) seedPile.scale.set(1 - age / 12000, 0.35 * (1 - age / 10000), 1 - age / 12000)
        swing.rotation.x = Math.sin(t / 900) * 0.25
        mirror.rotation.z = Math.sin(t / 1300) * 0.08
        if (fed && age > 1500) {
          // hops down to the dish and pecks
          bird.position.set(dish.position.x - 0.07, yb + 0.02, dish.position.z - 0.02); bird.rotation.y = 0.9
          hd.rotation.x = Math.max(0, Math.sin(t / 110)) * 0.9; hd.rotation.y = 0
          wings.forEach((w, i) => (w.rotation.z = (i ? -1 : 1) * Math.max(0, Math.sin(t / 300)) * 0.2))
          return
        }
        // every so often it rides the swing for a bit
        if (!fed && (t % 26000) > 19000) {
          const a = swing.rotation.x
          bird.position.set(0, swing.position.y - Math.cos(a) * 0.24 + 0.008, swing.position.z + Math.sin(a) * 0.24); bird.rotation.y = 0.2
          hd.rotation.x = Math.sin(t / 700) * 0.2; hd.rotation.y = Math.sin(t / 1100) * 0.6
          wings.forEach((w, i) => (w.rotation.z = (i ? -1 : 1) * (Math.sin(t / 2400) > 0.9 ? Math.abs(Math.sin(t / 40)) : 0)))
          return
        }
        const cyc = t / (fed ? 1200 : 4000), k = Math.floor(cyc) % 2, u = cyc % 1
        const [x0, y0] = perches[k], [x1, y1] = perches[1 - k]
        const hop = u > 0.85 ? (u - 0.85) / 0.15 : 0
        bird.position.set(x0 + (x1 - x0) * hop, y0 + 0.01 + (y1 - y0) * hop + Math.sin(hop * P) * 0.08, 0)
        bird.rotation.y = (k ? -1 : 1) * 0.5 + Math.sin(t / 1700) * 0.4
        hd.rotation.x = Math.max(0, Math.sin(t / (fed ? 120 : 600))) * 0.4
        hd.rotation.y = Math.sin(t / 900) * 0.5
        const flap = hop > 0 || fed ? Math.sin(t / 40) * 0.9 : 0
        wings.forEach((w, i) => (w.rotation.z = (i ? -1 : 1) * Math.abs(flap)))
      }
      break
    }
    case 'punching_bag': {
      const metal = std('#2a2234', 0.4, { metalness: 0.5 })
      cyl(g, 0.35, 0.38, 0.06, metal, 0, 0.03, -0.45, 20)
      rbox(g, 0.08, 2.5, 0.08, metal, 0, 1.25, -0.45, 0.02)
      rbox(g, 0.06, 0.06, 0.6, metal, 0, 2.45, -0.17, 0.02)
      const swing = new THREE.Group(); swing.position.set(0, 2.42, 0.08); g.add(swing)
      cyl(swing, 0.008, 0.008, 0.35, std('#c9c4d6', 0.3, { metalness: 0.8 }), 0, -0.18, 0, 4)
      const bag = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.75, 6, 16), std(c, 0.6)); bag.position.y = -0.8; bag.castShadow = true; swing.add(bag)
      for (const y of [-0.5, -1.1]) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.225, 0.012, 6, 24), std('#18141f', 0.5)); r.rotation.x = P / 2; r.position.y = y; swing.add(r) }
      let hit = 0
      out.anim = (t) => { hit += ((st.on ? 1 : 0) - hit) * 0.05; swing.rotation.x = -hit * (0.12 + 0.1 * Math.max(0, Math.sin(t / 160))); swing.rotation.z = hit * Math.sin(t / 240) * 0.05 }
      break
    }
    case 'telescope': {
      const dk = std('#2a2234', 0.4)
      for (let i = 0; i < 3; i++) { const a = (i / 3) * P * 2; const l = cyl(g, 0.02, 0.02, 1.2, dk, Math.cos(a) * 0.22, 0.58, Math.sin(a) * 0.22, 6); l.rotation.set(Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3) }
      const tube = new THREE.Group(); tube.position.set(0, 1.18, 0); tube.rotation.x = -0.6; g.add(tube)
      cyl(tube, 0.09, 0.07, 1.0, std(c, 0.3, { metalness: 0.4 }), 0, 0, 0.1, 18).rotation.x = P / 2
      cyl(tube, 0.095, 0.095, 0.05, std(accent, 0.3), 0, 0, -0.42, 18).rotation.x = P / 2
      cyl(tube, 0.025, 0.025, 0.12, dk, 0, 0, 0.64, 8).rotation.x = P / 2
      out.anim = (t) => { tube.rotation.y = st.on ? Math.sin(t / 3000) * 0.3 : 0 }
      break
    }
    case 'easel': {
      // the bot paints a new picture a stroke at a time
      const wood = std(c, 0.7)
      for (const sx of [-1, 1]) rbox(g, 0.05, 1.9, 0.05, wood, sx * 0.32, 0.95, 0.05, 0.01).rotation.z = sx * 0.12
      rbox(g, 0.05, 1.8, 0.05, wood, 0, 0.9, -0.35, 0.01).rotation.x = -0.25
      rbox(g, 0.85, 0.05, 0.12, wood, 0, 0.82, 0.1, 0.01)
      const cv = document.createElement('canvas'); cv.width = 128; cv.height = 96
      const x = cv.getContext('2d')!; x.fillStyle = '#fbfaff'; x.fillRect(0, 0, 128, 96)
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace
      rbox(g, 0.86, 0.66, 0.03, std('#fbfaff', 0.9), 0, 1.2, 0.11, 0.01)
      plane(g, 0.82, 0.62, new THREE.MeshBasicMaterial({ map: tex }), 0, 1.2, 0.13)
      const cols = ['#ff4fa3', '#2fd1c5', '#ffd36e', '#3a6ee8', '#2bb85a', accent, '#ff7a1a']
      let strokes = 0, last = 0
      out.anim = (t) => {
        if (!st.on || t - last < 380) return
        last = t
        if (strokes > 70) { x.fillStyle = '#fbfaff'; x.fillRect(0, 0, 128, 96); strokes = 0 }
        x.strokeStyle = cols[Math.floor(Math.random() * cols.length)]; x.lineWidth = 3 + Math.random() * 7; x.lineCap = 'round'
        const sx = Math.random() * 128, sy = Math.random() * 96
        x.beginPath(); x.moveTo(sx, sy); x.quadraticCurveTo(sx + (Math.random() - 0.5) * 60, sy + (Math.random() - 0.5) * 40, sx + (Math.random() - 0.5) * 50, sy + (Math.random() - 0.5) * 30); x.stroke()
        strokes++; tex.needsUpdate = true
      }
      break
    }
    case 'bonsai': {
      rbox(g, 0.6, 0.18, 0.4, std('#2a3a5a', 0.5), 0, 0.09, 0, 0.03)
      const gr = new THREE.Group(); gr.position.y = 0.18; g.add(gr); out.grow = gr
      const trunk = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.08, 0.2, 0), new THREE.Vector3(-0.06, 0.38, 0.02), new THREE.Vector3(0.05, 0.55, 0)])
      gr.add(new THREE.Mesh(new THREE.TubeGeometry(trunk, 20, 0.035, 6), std('#5a3b22', 0.9)))
      for (const [px, py, pz, r] of [[0.05, 0.62, 0, 0.18], [-0.2, 0.5, 0.05, 0.13], [0.22, 0.45, -0.03, 0.12], [0, 0.72, 0.05, 0.12]] as const) { const b = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), std(c, 0.8)); b.scale.y = 0.6; b.position.set(px, py, pz); b.castShadow = true; gr.add(b) }
      break
    }
    case 'sunflower': {
      cyl(g, 0.2, 0.16, 0.38, std('#3a6ee8', 0.7), 0, 0.19, 0, 16)
      const gr = new THREE.Group(); gr.position.y = 0.38; g.add(gr); out.grow = gr
      const heads: THREE.Group[] = []
      for (const [px, h, pz] of [[0, 1.0, 0], [-0.1, 0.8, 0.06], [0.11, 0.7, -0.05]] as const) {
        cyl(gr, 0.015, 0.02, h, std('#3fa45b', 0.8), px, h / 2, pz, 6)
        const lf = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), std('#3fa45b', 0.8)); lf.scale.set(1.3, 0.3, 0.6); lf.position.set(px + 0.06, h * 0.45, pz); gr.add(lf)
        const hd = new THREE.Group(); hd.position.set(px, h, pz + 0.02); gr.add(hd); heads.push(hd)
        for (let i = 0; i < 12; i++) { const a = (i / 12) * P * 2; const p = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), std(c, 0.7)); p.scale.set(0.5, 1.1, 0.2); p.position.set(Math.cos(a) * 0.09, Math.sin(a) * 0.09, 0); p.rotation.z = a - P / 2; hd.add(p) }
        cyl(hd, 0.065, 0.065, 0.03, std('#5a3b22', 0.9), 0, 0, 0.01, 14).rotation.x = P / 2
      }
      out.anim = (t) => heads.forEach((h, k) => (h.rotation.z = Math.sin(t / 1800 + k) * 0.08))
      break
    }
    // ---------- holidays
    case 'christmas_tree': {
      // the tree, with ornaments, twinkly lights and a glowing star
      cyl(g, 0.3, 0.26, 0.35, std('#c0392b', 0.6), 0, 0.175, 0, 18)
      cyl(g, 0.07, 0.08, 0.35, std('#5a3b22', 0.9), 0, 0.45, 0, 8)
      const green = std(c, 0.85)
      const tiers = [[0.95, 0.9, 0.95], [0.78, 0.8, 1.55], [0.58, 0.7, 2.1], [0.36, 0.55, 2.55]] as const
      for (const [r, h, y] of tiers) { const k = new THREE.Mesh(new THREE.ConeGeometry(r, h, 20), green); k.position.y = y; k.castShadow = true; g.add(k) }
      const orn = ['#e8324a', '#ffd36e', '#3a8bff', '#c9c4d6', accent]
      for (let i = 0; i < 22; i++) {
        const [r, h, y] = tiers[i % 3], a = i * 2.4, yy = y - h / 2 + 0.1 + ((i * 7) % 5) * 0.06
        const rr = r * (1 - (yy - (y - h / 2)) / h) + 0.03
        const o = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), std(orn[i % orn.length], 0.2, { metalness: 0.6 })); o.position.set(Math.cos(a) * rr, yy, Math.sin(a) * rr); g.add(o)
      }
      const bulbs = ['#ffd36e', '#ff3b3b', '#2bff6b', '#3a8bff'].map((k) => glow(k)), base = bulbs.map((m) => m.color.clone())
      for (let i = 0; i < 36; i++) {
        const u = i / 36, yy = 0.6 + u * 2.05, rr = 0.95 * (1 - u * 0.85) + 0.02, a = u * P * 9
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 4), bulbs[i % 4]); b.position.set(Math.cos(a) * rr, yy, Math.sin(a) * rr); g.add(b)
      }
      const shape = new THREE.Shape()
      for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.08 : 0.19, a = (i / 10) * P * 2 + P / 2; if (i) shape.lineTo(Math.cos(a) * r, Math.sin(a) * r); else shape.moveTo(Math.cos(a) * r, Math.sin(a) * r) }
      const star = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.04, bevelEnabled: false }), glow('#ffe066')); star.position.set(0, 2.98, -0.02); g.add(star)
      const l = new THREE.PointLight('#ffd9a0', 3, 5, 1.6); l.position.set(0, 1.8, 0.8); g.add(l)
      out.anim = (t) => { bulbs.forEach((m, k) => m.color.copy(base[k]).multiplyScalar(0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t / 330 + k * 1.6)))); star.rotation.y = Math.sin(t / 1400) * 0.4 }
      break
    }
    case 'presents': {
      const box = (w: number, h: number, d: number, col: string, rib: string, px: number, pz: number, ry: number) => {
        const p = new THREE.Group(); p.position.set(px, 0, pz); p.rotation.y = ry; g.add(p)
        rbox(p, w, h, d, std(col, 0.7), 0, h / 2, 0, 0.02)
        rbox(p, w + 0.01, h + 0.01, 0.06, std(rib, 0.4), 0, h / 2, 0, 0.01); rbox(p, 0.06, h + 0.01, d + 0.01, std(rib, 0.4), 0, h / 2, 0, 0.01)
        for (const sx of [-1, 1]) { const bow = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.018, 6, 12), std(rib, 0.4)); bow.position.set(sx * 0.05, h + 0.04, 0); bow.rotation.y = sx * 0.6; p.add(bow) }
        return p
      }
      box(0.5, 0.38, 0.5, c, '#ffd36e', -0.25, 0, 0.2)
      box(0.4, 0.3, 0.35, '#2bb85a', '#e8324a', 0.32, 0.1, -0.3)
      box(0.32, 0.24, 0.32, '#3a6ee8', '#f3f0ff', 0.05, 0.35, 0.5)
      const top = box(0.26, 0.2, 0.26, accent, '#ffd36e', -0.22, -0.02, 0.6); top.position.y = 0.39
      // the bot gives the little one a shake when it checks them out
      out.anim = (t) => { top.rotation.z = st.on ? Math.sin(t / 60) * 0.08 : 0 }
      break
    }
    case 'stocking': {
      rbox(g, 1.6, 0.06, 0.12, std('#5a3b22', 0.7), 0, 2.2, 0.06, 0.01)
      ;[c, '#2bb85a', '#3a6ee8'].forEach((col, i) => {
        const px = -0.5 + i * 0.5, m = std(col, 0.9)
        rbox(g, 0.2, 0.45, 0.08, m, px, 1.92, 0.06, 0.04)
        rbox(g, 0.3, 0.15, 0.08, m, px + 0.06, 1.69, 0.06, 0.05)
        rbox(g, 0.24, 0.1, 0.1, std('#f3f0ff', 1), px, 2.12, 0.07, 0.03)
      })
      break
    }
    case 'snowman': {
      const snow = std('#f8f8ff', 0.9), coal = std('#18141f', 0.6)
      for (const [r, y] of [[0.42, 0.38], [0.31, 0.98], [0.22, 1.42]] as const) { const b = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 14), snow); b.position.y = y; b.castShadow = true; g.add(b) }
      for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), coal); e.position.set(sx * 0.08, 1.48, 0.19); g.add(e) }
      for (const y of [0.85, 1.0, 1.15]) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), coal); b.position.set(0, y, 0.3 - Math.abs(y - 1) * 0.3); g.add(b) }
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.2, 8), std('#ff7a1a', 0.6)); nose.rotation.x = P / 2; nose.position.set(0, 1.42, 0.3); g.add(nose)
      cyl(g, 0.24, 0.24, 0.03, coal, 0, 1.6, 0, 18); cyl(g, 0.15, 0.15, 0.28, coal, 0, 1.75, 0, 18)
      const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.05, 8, 20), std(c, 1)); scarf.rotation.x = P / 2; scarf.position.y = 1.24; g.add(scarf)
      rbox(g, 0.1, 0.3, 0.04, std(c, 1), 0.12, 1.08, 0.22, 0.02)
      for (const sx of [-1, 1]) cyl(g, 0.015, 0.01, 0.5, std('#5a3b22', 0.9), sx * 0.45, 1.1, 0, 5).rotation.z = sx * 1.0
      break
    }
    case 'ny_balloons': case 'heart_balloons': {
      const heart = it.type === 'heart_balloons'
      rbox(g, 0.18, 0.1, 0.18, std('#c9c4d6', 0.3, { metalness: 0.7 }), 0, 0.05, 0, 0.03)
      const hs = new THREE.Shape(); hs.moveTo(0, -0.12); hs.bezierCurveTo(-0.22, 0.02, -0.12, 0.18, 0, 0.08); hs.bezierCurveTo(0.12, 0.18, 0.22, 0.02, 0, -0.12)
      const cols = heart ? [c, '#e8324a', '#ffb3d1', c] : [c, '#c9c4d6', accent, c, '#f3f0ff']
      const balloons = cols.map((col) => {
        const b = new THREE.Group(); g.add(b)
        const m = std(col, 0.2, { metalness: heart ? 0.2 : 0.8 })
        if (heart) { const h = new THREE.Mesh(new THREE.ExtrudeGeometry(hs, { depth: 0.06, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3 }), m); h.scale.setScalar(1.3); b.add(h) }
        else { const s0 = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), m); s0.scale.y = 1.2; b.add(s0) }
        return b
      })
      const strings = balloons.map(() => { const s0 = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 1, 3), std('#f3f0ff', 0.5)); g.add(s0); return s0 })
      if (!heart) {
        // the year that's coming (or just started)
        const d = new Date(), yr = d.getMonth() === 11 ? d.getFullYear() + 1 : d.getFullYear()
        const tex = canvasTex(128, 48, (x, w) => { x.fillStyle = c; x.font = 'bold 40px sans-serif'; x.textAlign = 'center'; x.fillText(String(yr), w / 2, 40) })
        plane(g, 0.5, 0.19, new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide }), 0, 0.2, 0.1)
      }
      out.anim = (t) => balloons.forEach((b, k) => {
        const a = (k / balloons.length) * P * 2
        b.position.set(Math.cos(a) * 0.28 + Math.sin(t / 1300 + k) * 0.04, 1.7 + (k % 3) * 0.22 + Math.sin(t / 900 + k * 1.3) * 0.05, Math.sin(a) * 0.2)
        b.rotation.z = Math.sin(t / 1100 + k) * 0.15
        const s0 = strings[k], len = b.position.y - 0.1
        s0.scale.y = len; s0.position.set(b.position.x / 2, 0.1 + len / 2, b.position.z / 2); s0.rotation.set(Math.atan2(b.position.z, len), 0, -Math.atan2(b.position.x, len))
      })
      break
    }
    case 'ny_banner': {
      const tex = canvasTex(320, 64, (x, w) => { x.fillStyle = '#18141f'; x.fillRect(0, 0, w, 64); x.shadowColor = c; x.shadowBlur = 10; x.fillStyle = c; x.font = 'bold 34px sans-serif'; x.textAlign = 'center'; x.fillText('HAPPY NEW YEAR', w / 2, 44) })
      plane(g, 2.6, 0.52, new THREE.MeshBasicMaterial({ map: tex }), 0, 3.3, 0.04)
      const conf = ['#ffd36e', '#ff4fa3', '#2fd1c5', accent].map((k) => glow(k, { side: THREE.DoubleSide }))
      const bits: THREE.Mesh[] = []
      for (let i = 0; i < 24; i++) bits.push(plane(g, 0.05, 0.03, conf[i % 4], 0, 0, 0.12))
      out.anim = (t) => bits.forEach((b, i) => { const u = (t / 5000 + i / 24) % 1; b.position.set(-1.3 + ((i * 37) % 26) / 10, 3.05 - u * 2.6, 0.12 + (i % 3) * 0.05); b.rotation.set(t / 300 + i, t / 400, i) })
      break
    }
    case 'red_lanterns': {
      rbox(g, 2.2, 0.04, 0.04, std('#5a3b22', 0.7), 0, 3.6, 0.25, 0.01)
      const lit: THREE.Mesh[] = []
      for (const [px, drop] of [[-0.8, 0.45], [0, 0.65], [0.8, 0.45]] as const) {
        const y = 3.6 - drop
        cyl(g, 0.006, 0.006, drop - 0.25, std('#ffd36e', 0.4), px, 3.6 - (drop - 0.25) / 2, 0.25, 4)
        const lan = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), new THREE.MeshStandardMaterial({ color: c, emissive: new THREE.Color(c), emissiveIntensity: 0.6, roughness: 0.6 })); lan.scale.y = 0.8; lan.position.set(px, y - 0.25, 0.25); g.add(lan); lit.push(lan)
        for (const dy of [-0.2, 0.2]) cyl(g, 0.1, 0.1, 0.05, std('#ffd36e', 0.3, { metalness: 0.6 }), px, y - 0.25 + dy, 0.25, 12)
        cyl(g, 0.015, 0.03, 0.25, std('#ffd36e', 0.6), px, y - 0.6, 0.25, 6)
      }
      const l = new THREE.PointLight('#ff6a4a', 3, 5, 1.6); l.position.set(0, 3, 0.8); g.add(l)
      out.anim = (t) => lit.forEach((m, k) => { m.rotation.y = Math.sin(t / 1500 + k) * 0.2; (m.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.5 + 0.15 * Math.sin(t / 500 + k * 2) })
      break
    }
    case 'rose_vase': {
      const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.09, 0.4, 16), new THREE.MeshStandardMaterial({ color: '#d8f2ff', transparent: true, opacity: 0.35, roughness: 0.05 })); glass.position.y = 0.2; g.add(glass)
      const gr = new THREE.Group(); gr.position.y = 0.2; g.add(gr); out.grow = gr
      for (const [px, h, pz] of [[0, 0.5, 0], [-0.07, 0.42, 0.04], [0.07, 0.45, -0.03], [0.02, 0.38, 0.07]] as const) {
        cyl(gr, 0.01, 0.01, h, std('#2b8a4a', 0.8), px, h / 2, pz, 5)
        const r = new THREE.Mesh(new THREE.DodecahedronGeometry(0.06, 0), std(c, 0.7)); r.position.set(px, h, pz); r.scale.y = 1.2; gr.add(r)
      }
      break
    }
    case 'clover_pot': {
      cyl(g, 0.22, 0.17, 0.3, std('#c96f4a', 0.8), 0, 0.15, 0)
      const gr = new THREE.Group(); gr.position.y = 0.3; g.add(gr); out.grow = gr
      for (const [px, pz, h] of [[0, 0, 0.32], [-0.1, 0.06, 0.24], [0.1, -0.05, 0.26], [0.04, 0.1, 0.2]] as const) {
        cyl(gr, 0.008, 0.008, h, std('#2b8a4a', 0.8), px, h / 2, pz, 4)
        for (let i = 0; i < 4; i++) { const a = (i / 4) * P * 2 + 0.4; const l = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), std(c, 0.8)); l.scale.set(1, 0.25, 1); l.position.set(px + Math.cos(a) * 0.045, h, pz + Math.sin(a) * 0.045); gr.add(l) }
      }
      break
    }
    case 'egg_basket': {
      const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.3, 18, 10, 0, P * 2, P / 2, P / 2), new THREE.MeshStandardMaterial({ color: c, roughness: 1, side: THREE.DoubleSide })); bowl.position.y = 0.3; g.add(bowl)
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.02, 6, 20, P), std(c, 1)); handle.position.y = 0.3; g.add(handle)
      cyl(g, 0.26, 0.26, 0.03, std('#7ad16b', 1), 0, 0.27, 0, 16).castShadow = false
      for (const [px, pz, col] of [[-0.1, 0, '#ffb3d1'], [0.08, 0.08, '#9ff7ff'], [0.1, -0.1, '#ffe066'], [-0.05, -0.12, '#c9b8ff'], [0, 0.12, '#b8f5c8']] as const) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 10), std(col, 0.4)); e.scale.y = 1.3; e.position.set(px, 0.34, pz); e.rotation.z = px * 3; g.add(e) }
      break
    }
    case 'beach_chair': {
      const wood = std('#d9b68a', 0.7)
      for (const sx of [-1, 1]) { rbox(g, 0.05, 0.05, 1.1, wood, sx * 0.3, 0.2, 0, 0.01).rotation.x = 0.15; rbox(g, 0.05, 1.0, 0.05, wood, sx * 0.3, 0.55, -0.4, 0.01).rotation.x = -0.45 }
      const tex = canvasTex(64, 128, (x, w, h) => { for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#f3f0ff' : c; x.fillRect((i * w) / 8, 0, w / 8, h) } })
      const fab = new THREE.MeshStandardMaterial({ map: tex, roughness: 1, side: THREE.DoubleSide })
      plane(g, 0.58, 0.6, fab, 0, 0.4, 0.05).rotation.x = -P / 2 + 0.15
      plane(g, 0.58, 0.75, fab, 0, 0.72, -0.35).rotation.x = -0.45
      // and a beach ball
      const bb = canvasTex(64, 32, (x, w, h) => { ['#ff3b3b', '#f3f0ff', '#3a8bff', '#f3f0ff', '#ffd36e', '#f3f0ff'].forEach((k, i) => { x.fillStyle = k; x.fillRect((i * w) / 6, 0, w / 6, h) }) })
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), new THREE.MeshStandardMaterial({ map: bb, roughness: 0.5 })); ball.position.set(0.65, 0.16, 0.2); ball.castShadow = true; g.add(ball)
      break
    }
    case 'palm_tree': {
      cyl(g, 0.3, 0.24, 0.4, std('#c96f4a', 0.8), 0, 0.2, 0)
      const gr = new THREE.Group(); gr.position.y = 0.4; g.add(gr); out.grow = gr
      const bark = std('#8a6a48', 0.9)
      for (let i = 0; i < 7; i++) cyl(gr, 0.08 - i * 0.004, 0.09 - i * 0.004, 0.28, bark, Math.sin(i * 0.25) * 0.12, 0.14 + i * 0.26, 0, 10).rotation.z = -0.08
      const cx = Math.sin(1.5) * 0.12 + 0.05, cy = 1.95
      const fronds: THREE.Mesh[] = []
      for (let i = 0; i < 8; i++) { const a = (i / 8) * P * 2; const f = new THREE.Mesh(new THREE.SphereGeometry(0.4, 10, 6), std(c, 0.8, { side: THREE.DoubleSide })); f.scale.set(1.4, 0.05, 0.35); f.position.set(cx + Math.cos(a) * 0.45, cy - 0.12, Math.sin(a) * 0.45); f.rotation.set(0, -a, -0.45); gr.add(f); fronds.push(f) }
      for (let i = 0; i < 3; i++) { const n = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), std('#5a3b22', 0.8)); n.position.set(cx + Math.cos(i * 2) * 0.08, cy - 0.1, Math.sin(i * 2) * 0.08); gr.add(n) }
      out.anim = (t) => fronds.forEach((f, i) => (f.rotation.z = -0.45 + Math.sin(t / 1100 + i) * 0.06))
      break
    }
    case 'pumpkin': {
      const body = new THREE.Group(); body.position.y = 0.3; g.add(body)
      for (let i = 0; i < 8; i++) { const a = (i / 8) * P * 2; const lobe = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), std(c, 0.7)); lobe.scale.set(0.55, 0.85, 0.75); lobe.position.set(Math.cos(a) * 0.15, 0, Math.sin(a) * 0.15); lobe.rotation.y = -a; lobe.castShadow = true; body.add(lobe) }
      cyl(g, 0.03, 0.04, 0.15, std('#3b5a22', 0.8), 0, 0.58, 0, 6)
      const face = canvasTex(128, 96, (x) => {
        x.fillStyle = '#ffcf4a'
        x.beginPath(); x.moveTo(30, 40); x.lineTo(46, 18); x.lineTo(56, 40); x.fill()
        x.beginPath(); x.moveTo(72, 40); x.lineTo(82, 18); x.lineTo(98, 40); x.fill()
        x.beginPath(); x.moveTo(22, 58); x.lineTo(40, 68); x.lineTo(52, 60); x.lineTo(64, 70); x.lineTo(76, 60); x.lineTo(88, 68); x.lineTo(106, 58); x.lineTo(92, 84); x.lineTo(36, 84); x.closePath(); x.fill()
      })
      const fm = new THREE.MeshBasicMaterial({ map: face, transparent: true, depthWrite: false })
      plane(g, 0.36, 0.27, fm, 0, 0.3, 0.33)
      const l = new THREE.PointLight('#ffa040', 2, 3, 1.6); l.position.set(0, 0.35, 0.5); g.add(l)
      out.anim = (t) => { const f = 0.75 + 0.25 * Math.sin(t / 90) * Math.sin(t / 37); l.intensity = 2 * f; fm.opacity = 0.7 + 0.3 * f }
      break
    }
    case 'ghost': {
      const pts = [new THREE.Vector2(0, 0.62), new THREE.Vector2(0.18, 0.58), new THREE.Vector2(0.28, 0.42), new THREE.Vector2(0.3, 0.15), new THREE.Vector2(0.34, -0.15), new THREE.Vector2(0.4, -0.3)]
      const ghost = new THREE.Group(); g.add(ghost)
      ghost.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 24), new THREE.MeshStandardMaterial({ color: c, transparent: true, opacity: 0.85, side: THREE.DoubleSide, emissive: new THREE.Color('#9ff7ff'), emissiveIntensity: 0.15 })))
      for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), std('#18141f', 0.5)); e.scale.y = 1.4; e.position.set(sx * 0.09, 0.42, 0.25); ghost.add(e) }
      const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), std('#18141f', 0.5)); mouth.position.set(0, 0.3, 0.28); ghost.add(mouth)
      // it says boo when the bot comes over
      out.anim = (t) => { ghost.position.y = 0.75 + Math.sin(t / 800) * 0.12; ghost.rotation.y = Math.sin(t / 2000) * 0.3; ghost.rotation.z = Math.sin(t / 1300) * 0.06; mouth.scale.y = st.on ? 1.6 + Math.sin(t / 120) * 0.5 : 1 }
      break
    }
    case 'spider_web': {
      const tex = canvasTex(256, 256, (x, w) => {
        x.strokeStyle = 'rgba(240,240,255,.85)'; x.lineWidth = 1.5
        for (let i = 0; i < 10; i++) { const a = (i / 10) * P * 2; x.beginPath(); x.moveTo(w / 2, w / 2); x.lineTo(w / 2 + Math.cos(a) * 128, w / 2 + Math.sin(a) * 128); x.stroke() }
        for (let r = 14; r < 124; r += 14) { x.beginPath(); for (let i = 0; i <= 10; i++) { const a = (i / 10) * P * 2, rr = r - (i % 2) * 3; const px = w / 2 + Math.cos(a) * rr, py = w / 2 + Math.sin(a) * rr; if (i) x.lineTo(px, py); else x.moveTo(px, py) } x.stroke() }
      })
      plane(g, 1.4, 1.4, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }), 0, 3.2, 0.03)
      const spider = new THREE.Group(); g.add(spider)
      const sm = std('#18141f', 0.5)
      spider.add(new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), sm))
      for (let i = 0; i < 8; i++) cyl(spider, 0.006, 0.006, 0.12, sm, (i < 4 ? -1 : 1) * 0.07, 0, ((i % 4) - 1.5) * 0.03, 3).rotation.z = (i < 4 ? 1 : -1) * 1.0
      for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 4), glow('#ff3b3b')); e.position.set(sx * 0.02, 0.02, 0.055); spider.add(e) }
      const thread = cyl(g, 0.002, 0.002, 1, std('#f3f0ff', 0.5), 0, 0, 0.06, 3)
      out.anim = (t) => { const y = 3.2 - (0.5 + 0.5 * Math.sin(t / 2500)) * 1.2; spider.position.set(0, y, 0.08); thread.scale.y = 3.2 - y + 0.01; thread.position.y = (3.2 + y) / 2 }
      break
    }
    case 'candy_bowl': {
      cyl(g, 0.22, 0.25, 0.6, std('#2a2234', 0.5), 0, 0.3, 0, 16)
      const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.28, 18, 10, 0, P * 2, P / 2, P / 2), new THREE.MeshStandardMaterial({ color: c, roughness: 0.3, side: THREE.DoubleSide })); bowl.position.y = 0.88; g.add(bowl)
      const cols = ['#ff7a1a', '#ffd36e', '#ff4fa3', '#2bb85a', '#e8324a', '#f3f0ff']
      for (let i = 0; i < 16; i++) {
        const a = i * 2.4, r = 0.05 + (i % 4) * 0.045
        const k = i % 3 ? new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), std(cols[i % 6], 0.3)) : new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, 0.04), std(cols[i % 6], 0.3))
        k.position.set(Math.cos(a) * r, 0.7 + 0.03 * (i % 3), Math.sin(a) * r); k.rotation.y = a; g.add(k)
      }
      break
    }
    case 'fall_wreath': {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.08, 8, 28), std('#6b4a2f', 1)); ring.position.set(0, 2.4, 0.06); g.add(ring)
      const cols = [c, '#ff7a1a', '#ffd36e', '#c0392b', '#8a5a22']
      for (let i = 0; i < 26; i++) { const a = (i / 26) * P * 2; const l = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), std(cols[i % 5], 0.8)); l.scale.set(1, 0.6, 0.25); l.position.set(Math.cos(a) * 0.42, 2.4 + Math.sin(a) * 0.42, 0.1 + (i % 2) * 0.03); l.rotation.z = a + (i % 3); g.add(l) }
      for (const px of [-0.12, 0.12]) { const acorn = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), std('#a0703a', 0.7)); acorn.scale.y = 1.3; acorn.position.set(px, 2.0, 0.14); g.add(acorn) }
      break
    }
  }
  g.position.set(it.x, 0, it.z)
  g.rotation.y = -it.rot * (Math.PI / 2)
  g.userData.itemId = it.id
  return out
}

// ---------------------------------------------------------------- the shell
export type Shell = { group: THREE.Group; walls: { mesh: THREE.Object3D; side: 'back' | 'front' | 'left' | 'right' }[]; floorMat: THREE.MeshStandardMaterial; wallMat: THREE.MeshStandardMaterial; led: THREE.MeshBasicMaterial; ledLights: THREE.PointLight[] }
export function buildShell(layout: Required<RoomLayout>): Shell {
  const g = new THREE.Group()
  const floorTex = canvasTex(512, 512, (x, w, h) => {
    const planks = 8
    for (let i = 0; i < planks; i++) {
      const v = 0.85 + Math.random() * 0.3
      x.fillStyle = `rgba(255,255,255,${(v - 0.85) * 0.5})`; x.fillRect(0, (i * h) / planks, w, h / planks)
      x.fillStyle = 'rgba(0,0,0,0.22)'; x.fillRect(0, (i * h) / planks, w, 2)
      x.fillRect(Math.random() * w, (i * h) / planks, 2, h / planks)
      for (let k = 0; k < 10; k++) { x.fillStyle = `rgba(0,0,0,${0.015 + Math.random() * 0.035})`; x.fillRect(0, (i * h) / planks + 3 + Math.random() * (h / planks - 6), w, 1 + Math.random() * 2) }
    }
  })
  floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping; floorTex.repeat.set(2, 2)
  const floorMat = std(layout.floor, 0.8, { map: floorTex })
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, HALF * 2), floorMat)
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; floor.name = 'floor'; g.add(floor)
  const wallMat = std(layout.wall, 0.95, { side: THREE.FrontSide })
  const trim = std(shade(layout.wall, 0.7), 0.6)
  const walls: Shell['walls'] = []
  const wall = (side: 'back' | 'front' | 'left' | 'right') => {
    const w = new THREE.Group()
    const m = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, H), wallMat); m.position.y = H / 2; m.receiveShadow = true; w.add(m)
    const b = new THREE.Mesh(new THREE.BoxGeometry(HALF * 2, 0.16, 0.04), trim); b.position.set(0, 0.08, 0.02); w.add(b)
    const rot = { back: 0, left: Math.PI / 2, right: -Math.PI / 2, front: Math.PI }[side]
    w.rotation.y = rot
    w.position.set(side === 'left' ? -HALF : side === 'right' ? HALF : 0, 0, side === 'back' ? -HALF : side === 'front' ? HALF : 0)
    g.add(w); walls.push({ mesh: w, side })
  }
  ;(['back', 'front', 'left', 'right'] as const).forEach(wall)
  // LED strips along the top of the walls, like the 3D-PC room
  const led = new THREE.MeshBasicMaterial({ color: layout.accent })
  const ledLights: THREE.PointLight[] = []
  for (const s of walls) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(HALF * 2 - 0.1, 0.05, 0.05), led); strip.position.set(0, H - 0.1, 0.05); s.mesh.add(strip)
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2 - 0.1, 0.9), new THREE.MeshBasicMaterial({ map: glowTex(), color: layout.accent, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
    glow.position.set(0, H - 0.55, 0.01); s.mesh.add(glow)
    const l = new THREE.PointLight(layout.accent, 5, 8, 1.6); l.position.set(0, H - 0.4, 0.6); s.mesh.add(l); ledLights.push(l)
  }
  return { group: g, walls, floorMat, wallMat, led, ledLights }
}
let glowCache: THREE.Texture | null = null
function glowTex() {
  return (glowCache ||= canvasTex(8, 128, (x, w, h) => {
    const gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.15, 'rgba(255,255,255,0.3)'); gr.addColorStop(1, 'rgba(255,255,255,0)')
    x.fillStyle = gr; x.fillRect(0, 0, w, h)
  }))
}

/** a pet food bowl on the floor: kibble shows up when it's fed and goes down as the pet eats. anim() says if it's eating now. */
function petBowl(g: THREE.Group, x: number, z: number, color: string, kib: string) {
  const b = new THREE.Group(); b.position.set(x, 0, z); g.add(b)
  const m = std(color, 0.4)
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.08, 0.06, 18, 1, true), new THREE.MeshStandardMaterial({ color, roughness: 0.4, side: THREE.DoubleSide })); wall.position.y = 0.03; wall.castShadow = true; b.add(wall)
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.01, 18), m); base.position.y = 0.005; b.add(base)
  const food = new THREE.Mesh(new THREE.SphereGeometry(0.095, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: kib, roughness: 1, flatShading: true })); food.scale.y = 0.3; food.position.y = 0.02; b.add(food)
  return {
    anim(t: number, until: number, len: number) {
      const age = len - (until - t), on = age >= 0 && age < len
      food.visible = on
      if (on) { const left = 1 - Math.max(0, age - 1800) / (len - 1800); food.scale.set(0.4 + 0.6 * left, 0.3 * left + 0.02, 0.4 + 0.6 * left) }
      return on && age > 1800
    },
  }
}

/** a smooth tapered tube along a moving line of points (the snake's body): one mesh, rebuilt in place each frame.
 *  rad(i) = thickness at point i, col(i, angle) = colour at point i around the body (angle PI = underneath). */
function taperTube(n: number, radial: number, rad: (i: number) => number, col: (i: number, a: number) => THREE.Color) {
  const ring = radial + 1
  const pos = new Float32Array(n * ring * 3), nor = new Float32Array(n * ring * 3), clr = new Float32Array(n * ring * 3)
  const idx: number[] = []
  for (let i = 0; i < n; i++) for (let j = 0; j < ring; j++) {
    const c = col(i, (j / radial) * Math.PI * 2); clr.set([c.r, c.g, c.b], (i * ring + j) * 3)
    if (i < n - 1 && j < radial) { const a = i * ring + j, b = a + ring; idx.push(a, b, a + 1, b, b + 1, a + 1) }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('color', new THREE.BufferAttribute(clr, 3))
  geo.setIndex(idx)
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.05 }))
  mesh.castShadow = true; mesh.frustumCulled = false
  const T = new THREE.Vector3(), S = new THREE.Vector3(), Nn = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), o = new THREE.Vector3()
  const update = (p: THREE.Vector3[]) => {
    for (let i = 0; i < n; i++) {
      T.subVectors(p[Math.min(n - 1, i + 1)], p[Math.max(0, i - 1)]).normalize()
      S.crossVectors(T, up); if (S.lengthSq() < 1e-6) S.set(1, 0, 0); S.normalize()
      Nn.crossVectors(S, T).normalize()
      const r = rad(i)
      for (let j = 0; j < ring; j++) {
        const a = (j / radial) * Math.PI * 2
        o.copy(Nn).multiplyScalar(Math.cos(a)).addScaledVector(S, Math.sin(a))
        const k = (i * ring + j) * 3
        pos[k] = p[i].x + o.x * r; pos[k + 1] = p[i].y + o.y * r * 0.82; pos[k + 2] = p[i].z + o.z * r
        nor[k] = o.x; nor[k + 1] = o.y; nor[k + 2] = o.z
      }
    }
    geo.attributes.position.needsUpdate = true; geo.attributes.normal.needsUpdate = true
  }
  return { mesh, update }
}
