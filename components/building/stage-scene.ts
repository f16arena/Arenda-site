// 3D-сцена здания на главной: этажи разведены по высоте, чтобы каждое
// помещение было видно сразу. Загружается отдельным куском и только в браузере.

import * as THREE from "three"
import type { RoomState, StageData } from "@/lib/building-stage"
import type { Point } from "@/lib/floor-layout"

export const STATE_COLOR: Record<RoomState, string> = {
  paid: "#3f74b8", debt: "#cf4534", sign: "#db9a2c", free: "#3f9a68", repair: "#94a1ad",
}
const WALL_H = 2.3
const FLOOR_GAP = 6.4
const MAX_PIXEL_RATIO = 2

type Label = { el: HTMLElement; id: string; x: number; y: number; w: number; h: number }

function inside(p: Point, poly: Point[]): boolean {
  let hit = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) hit = !hit
  }
  return hit
}

/** Точка внутри контура для подписи: середина, а у изогнутых комнат — ближайшая внутренняя. */
function anchor(poly: Point[]): Point {
  const c = { x: poly.reduce((s, p) => s + p.x, 0) / poly.length, y: poly.reduce((s, p) => s + p.y, 0) / poly.length }
  if (inside(c, poly)) return c
  const xs = poly.map((p) => p.x), ys = poly.map((p) => p.y)
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
  let best = c, dist = Infinity
  for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) {
    const p = { x: x0 + ((x1 - x0) * i) / 12, y: y0 + ((y1 - y0) * j) / 12 }
    const d = Math.hypot(p.x - c.x, p.y - c.y)
    if (d < dist && inside(p, poly)) { best = p; dist = d }
  }
  return best
}

/** Много одинаковых коробок одним вызовом отрисовки. */
class Boxes {
  private items: THREE.Matrix4[] = []
  add(w: number, h: number, d: number, x: number, y: number, z: number, angle = 0) {
    this.items.push(new THREE.Matrix4().compose(
      new THREE.Vector3(x, y + h / 2, z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle),
      new THREE.Vector3(w, h, d),
    ))
  }
  mesh(material: THREE.Material, shadow: boolean): THREE.InstancedMesh {
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, this.items.length)
    this.items.forEach((matrix, i) => m.setMatrixAt(i, matrix))
    m.castShadow = shadow
    m.receiveShadow = shadow
    return m
  }
}

export class StageScene {
  readonly canvas: HTMLCanvasElement
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(26, 1, 1, 2000)
  private groups = new Map<string, THREE.Group>()
  private rooms = new Map<string, { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>; at: THREE.Vector3; state: RoomState }>()
  private theta = 0.32
  private phi = 0.68
  private observer: ResizeObserver
  private frame = 0
  private abort = new AbortController()

  constructor(private host: HTMLElement, private labels: HTMLElement, data: StageData, onPick: (id: string) => void) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO))
    this.renderer.shadowMap.enabled = true
    this.canvas = this.renderer.domElement
    this.canvas.setAttribute("aria-hidden", "true")
    this.canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;touch-action:pan-y;cursor:grab"
    host.prepend(this.canvas)
    this.build(data)

    const signal = this.abort.signal
    let drag: { x: number; y: number; theta: number; phi: number; moved: number } | null = null
    this.canvas.addEventListener("pointerdown", (e) => {
      drag = { x: e.clientX, y: e.clientY, theta: this.theta, phi: this.phi, moved: 0 }
      this.canvas.setPointerCapture(e.pointerId)
    }, { signal })
    this.canvas.addEventListener("pointermove", (e) => {
      if (!drag) return
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y
      drag.moved = Math.max(drag.moved, Math.hypot(dx, dy))
      this.theta = drag.theta - dx * 0.007
      // Пальцем вверх-вниз листают страницу, поэтому наклон — только мышью.
      if (e.pointerType === "mouse") this.phi = Math.min(1.3, Math.max(0.3, drag.phi + dy * 0.005))
      this.render()
    }, { signal })
    this.canvas.addEventListener("pointerup", (e) => {
      if (drag && drag.moved < 6) {
        const id = this.hit(e)
        if (id) onPick(id)
      }
      drag = null
    }, { signal })
    this.canvas.addEventListener("pointercancel", () => { drag = null }, { signal })

    this.observer = new ResizeObserver(() => this.resize())
    this.observer.observe(host)
  }

  private build(data: StageData) {
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xb4bfc9, 2.1))
    const sun = new THREE.DirectionalLight(0xfff4e2, 1.7)
    this.scene.add(sun, sun.target)

    const white = new THREE.MeshLambertMaterial({ color: 0xf7f8f9 })
    const slab = new THREE.MeshLambertMaterial({ color: 0xd3dae0 })
    const hall = new THREE.MeshLambertMaterial({ color: 0xe6eaee })
    const ground = new THREE.MeshLambertMaterial({ color: 0xe1e6e3 })
    const glass = new THREE.MeshLambertMaterial({ color: 0x9cc4e4, transparent: true, opacity: 0.26, depthWrite: false })

    const inner = data.floors.filter((f) => f.kind === "FLOOR")
    const depth = Math.max(8, ...inner.map((f) => f.depth))
    let level = 0
    for (const f of data.floors) {
      const g = new THREE.Group()
      this.groups.set(f.id, g)
      this.scene.add(g)
      const rooms = data.rooms.filter((r) => r.floorId === f.id)
      const outlines = [...rooms.map((r) => r.outline), ...f.common]
      if (f.kind === "TERRITORY") g.position.set(0, 0, depth / 2 + f.depth / 2 + 4)
      else if (f.kind === "ROOF") g.position.y = inner.length * FLOOR_GAP
      else g.position.y = level++ * FLOOR_GAP

      const pts = outlines.flat()
      if (pts.length) {
        const box = new THREE.Box2().setFromPoints(pts.map((p) => new THREE.Vector2(p.x, p.y)))
        const pad = f.kind === "TERRITORY" ? 2 : 0.5
        const base = new Boxes()
        base.add(box.max.x - box.min.x + pad, 0.35, box.max.y - box.min.y + pad, (box.max.x + box.min.x) / 2, -0.4, (box.max.y + box.min.y) / 2)
        g.add(base.mesh(f.kind === "TERRITORY" ? ground : slab, true))
      }
      for (const c of f.common) g.add(this.plate(c, hall, 0.06))
      for (const r of rooms) {
        const mesh = this.plate(r.outline, new THREE.MeshLambertMaterial({ color: STATE_COLOR[r.state] }), 0.14)
        mesh.userData.id = r.id
        g.add(mesh)
        const a = anchor(r.outline)
        this.rooms.set(r.id, { mesh, at: new THREE.Vector3(a.x, f.kind === "FLOOR" ? WALL_H : 1, a.y).add(g.position), state: r.state })
      }
      if (f.kind === "FLOOR") this.walls(g, outlines, white, glass)
      const tables = new Boxes()
      if (f.kind === "FLOOR") for (const r of rooms) if (r.tenant) this.furnish(tables, r.outline)
      g.add(tables.mesh(white, false))
    }

    const size = this.bounds(() => true)
    const c = size.getCenter(new THREE.Vector3()), radius = size.getSize(new THREE.Vector3()).length() / 2 || 10
    sun.position.set(c.x - radius * 0.7, c.y + radius * 1.6, c.z + radius * 1.1)
    sun.target.position.copy(c)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    Object.assign(sun.shadow.camera, { left: -radius, right: radius, top: radius, bottom: -radius, near: 1, far: radius * 5 })
    sun.shadow.normalBias = 0.05
    sun.shadow.intensity = 0.45
  }

  private plate(outline: Point[], material: THREE.MeshLambertMaterial, h: number) {
    const shape = new THREE.Shape(outline.map((p) => new THREE.Vector2(p.x, -p.y)))
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2)
    const m = new THREE.Mesh(geometry, material)
    m.receiveShadow = true
    return m
  }

  /** Внутренние стены — с проёмом под дверь, наружные — окнами. */
  private walls(g: THREE.Group, outlines: Point[][], white: THREE.Material, glass: THREE.Material) {
    const solid = new Boxes(), panes = new Boxes()
    const drawn = new Set<string>()
    const key = (p: Point) => `${Math.round(p.x * 10)},${Math.round(p.y * 10)}`
    for (const poly of outlines) {
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length]
        const len = Math.hypot(b.x - a.x, b.y - a.y)
        if (len < 0.2) continue
        const k = [key(a), key(b)].sort().join("|")
        if (drawn.has(k)) continue
        drawn.add(k)
        const ux = (b.x - a.x) / len, uy = (b.y - a.y) / len, angle = -Math.atan2(uy, ux)
        const at = (t: number) => ({ x: a.x + ux * t, z: a.y + uy * t })
        const mid = at(len / 2)
        const neighbours = [1, -1].filter((s) => outlines.some((o) => inside({ x: mid.x - uy * 0.4 * s, y: mid.z + ux * 0.4 * s }, o)))
        if (neighbours.length > 1) {
          solid.add(len, WALL_H, 0.14, mid.x, 0, mid.z, angle)
          continue
        }
        const n = Math.max(1, Math.round(len / 2.6)), step = len / n
        solid.add(len, 0.55, 0.2, mid.x, 0, mid.z, angle)
        solid.add(len, 0.2, 0.2, mid.x, WALL_H - 0.2, mid.z, angle)
        panes.add(len, WALL_H - 0.75, 0.05, mid.x, 0.55, mid.z, angle)
        for (let j = 0; j <= n; j++) { const p = at(j * step); solid.add(0.2, WALL_H, 0.22, p.x, 0, p.z, angle) }
      }
    }
    g.add(solid.mesh(white, true), panes.mesh(glass, false))
  }

  /** Несколько столов в занятых помещениях: сразу видно, что там работают. */
  private furnish(to: Boxes, poly: Point[]) {
    const xs = poly.map((p) => p.x), ys = poly.map((p) => p.y)
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
    const cols = Math.min(4, Math.floor((x1 - x0) / 2.8)), rows = Math.min(3, Math.floor((y1 - y0) / 2.8))
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const x = x0 + ((i + 0.5) * (x1 - x0)) / cols, y = y0 + ((j + 0.5) * (y1 - y0)) / rows
      if (![[-0.9, -0.6], [0.9, -0.6], [0.9, 0.6], [-0.9, 0.6]].every(([dx, dy]) => inside({ x: x + dx, y: y + dy }, poly))) continue
      to.add(1.5, 0.1, 0.8, x, 0.75, y)
      to.add(0.1, 0.65, 0.7, x - 0.6, 0.12, y)
      to.add(0.1, 0.65, 0.7, x + 0.6, 0.12, y)
    }
  }

  /** floor: id этажа или "" — все; filter: подсветить одно состояние. */
  update(floor: string, filter: RoomState | null, selected: string | null) {
    for (const [id, g] of this.groups) g.visible = !floor || id === floor
    for (const [id, r] of this.rooms) {
      r.mesh.material.color.set(filter && filter !== r.state ? "#dfe4e8" : STATE_COLOR[r.state])
      r.mesh.material.emissive.set(id === selected ? STATE_COLOR[r.state] : "#000000")
      r.mesh.material.emissiveIntensity = 0.35
    }
    this.resize()
  }

  private bounds(visible: (g: THREE.Object3D) => boolean) {
    const box = new THREE.Box3()
    for (const g of this.groups.values()) if (visible(g) && g.children.length) box.expandByObject(g)
    return box.isEmpty() ? box.set(new THREE.Vector3(-5, 0, -5), new THREE.Vector3(5, 3, 5)) : box
  }

  private resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight
    if (!w || !h) return
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.render()
  }

  private render() {
    cancelAnimationFrame(this.frame)
    this.frame = requestAnimationFrame(() => this.draw())
  }

  private draw() {
    const box = this.bounds((g) => g.visible)
    const c = box.getCenter(new THREE.Vector3())
    const dir = new THREE.Vector3(Math.cos(this.phi) * Math.sin(this.theta), Math.sin(this.phi), Math.cos(this.phi) * Math.cos(this.theta))
    // Отодвигаем камеру ровно настолько, чтобы здание целиком попало в кадр.
    const right = new THREE.Vector3(Math.cos(this.theta), 0, -Math.sin(this.theta))
    const up = new THREE.Vector3().crossVectors(dir, right)
    const tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))
    let dist = 0
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
      const v = new THREE.Vector3(x, y, z).sub(c)
      dist = Math.max(dist, v.dot(dir) + Math.abs(v.dot(up)) / (tan * 0.9), v.dot(dir) + Math.abs(v.dot(right)) / (tan * this.camera.aspect * 0.92))
    }
    this.camera.position.copy(c).addScaledVector(dir, dist)
    this.camera.near = Math.max(0.5, dist / 50)
    this.camera.far = dist * 4
    this.camera.lookAt(c)
    this.camera.updateProjectionMatrix()
    this.camera.updateMatrixWorld()
    this.renderer.render(this.scene, this.camera)
    this.placeLabels()
  }

  /** Подписи ставим по важности; те, что накрыли бы соседа, прячем — комната нажимается и без подписи. */
  private placeLabels() {
    const w = this.host.clientWidth, h = this.host.clientHeight, v = new THREE.Vector3()
    const rank = (el: HTMLElement) => Number(el.dataset.rank ?? 9)
    const items = [...this.labels.querySelectorAll<HTMLElement>("[data-room]")].sort((a, b) => rank(a) - rank(b))
    const shown: Label[] = []
    for (const el of items) {
      const id = el.dataset.room ?? "", room = this.rooms.get(id)
      if (!room) continue
      v.copy(room.at).project(this.camera)
      const lw = el.offsetWidth / 2, lh = el.offsetHeight / 2
      const x = Math.min(w - lw - 4, Math.max(lw + 4, ((v.x + 1) / 2) * w))
      const y0 = ((1 - v.y) / 2) * h
      const free = (y: number) => y > lh && y < h - lh && shown.every((s) => Math.abs(s.x - x) >= s.w + lw + 4 || Math.abs(s.y - y) >= s.h + lh + 4)
      const y = [0, -0.7, 0.7, -1.4, 1.4].map((k) => y0 + k * lh * 2).find(free)
      el.style.visibility = y === undefined ? "hidden" : "visible"
      if (y === undefined) continue
      el.style.transform = `translate(-50%,-50%) translate(${x}px,${y}px)`
      shown.push({ el, id, x, y, w: lw, h: lh })
    }
  }

  private hit(e: PointerEvent): string | null {
    const b = this.canvas.getBoundingClientRect()
    const ray = new THREE.Raycaster()
    ray.setFromCamera(new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2), this.camera)
    const meshes = [...this.rooms.values()].map((r) => r.mesh).filter((m) => m.parent?.visible)
    return ray.intersectObjects(meshes, false)[0]?.object.userData.id ?? null
  }

  dispose() {
    cancelAnimationFrame(this.frame)
    this.abort.abort()
    this.observer.disconnect()
    this.scene.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) o.dispose()
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose()
        for (const m of [o.material].flat()) (m as THREE.Material).dispose()
      }
    })
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.canvas.remove()
  }
}
