import * as THREE from 'three';
import { corkArea, glazing, panelArea, rugArea } from '../engine/fixes.ts';
import type { Seat } from '../engine/layout.ts';
import { buildScene, type Scene } from '../engine/scene.ts';
import type { Room } from '../engine/schema.ts';
import { seatTone } from '../ui/tone.ts';
import { WaveField } from '../ui/waves.ts';
import { BoardText, corkBoard, floorCovering, palette, tileCeiling, wallPaint, type Palette } from './textures.ts';

export type Eye = 'model' | 'seat';
export interface SeatLook {
  words: number;
  inEarshot: boolean;
}

const EYE = 1.17;
const WAVE_H = 1.02;

/** A value that follows its goal on a damped spring. */
class Spring {
  v = 0;
  constructor(public x: number, public goal: number, private k = 60, private zeta = 1) {}
  step(dt: number): boolean {
    const c = 2 * this.zeta * Math.sqrt(this.k);
    this.v += (this.k * (this.goal - this.x) - c * this.v) * dt;
    this.x += this.v * dt;
    if (Math.abs(this.goal - this.x) < 1e-4 && Math.abs(this.v) < 1e-3) {
      this.x = this.goal;
      this.v = 0;
      return false;
    }
    return true;
  }
  jump(x: number): void {
    this.x = x;
    this.goal = x;
    this.v = 0;
  }
}

/** Plan x runs away from the board, plan y across. Here y is up. */
const at = (x: number, y: number, up: number): THREE.Vector3 => new THREE.Vector3(x, up, y);

export class Room3D {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(50, 1, 0.05, 120);
  private shell = new THREE.Group();
  private crowd = new THREE.Group();
  private extras = new THREE.Group();
  private hemi = new THREE.HemisphereLight();
  private sun = new THREE.DirectionalLight();
  private lamp = new THREE.PointLight();
  private p: Palette = palette();
  private room: Room | null = null;
  private s: Scene | null = null;
  private looks: SeatLook[] = [];
  private bodies: THREE.InstancedMesh | null = null;
  private heads: THREE.InstancedMesh | null = null;
  private fans: THREE.Object3D[] = [];
  private grow = new Map<string, { obj: THREE.Object3D; axis: 'x' | 'y' | 'z' | 'drop'; s: Spring; base: number }>();
  private sashes: Array<{ obj: THREE.Object3D; s: Spring }> = [];
  private ring!: THREE.Mesh;
  private board: BoardText | null = null;
  private hang: THREE.Group | null = null;
  private marks: THREE.Mesh | null = null;
  private markC = document.createElement('canvas');
  private markT = new THREE.CanvasTexture(this.markC);
  private words: Array<{ letters: string[]; ink: number[] }> = [];
  private waves: WaveField | null = null;
  private waveC = document.createElement('canvas');
  private waveX = this.waveC.getContext('2d');
  private waveT = new THREE.CanvasTexture(this.waveC);
  private wavesWere = false;
  private tones: Float32Array = new Float32Array();
  private toneGoal: Float32Array = new Float32Array();
  private toneAt: Float32Array = new Float32Array();
  private mode: Eye = 'model';
  private yaw = new Spring(0.72, 0.72, 90);
  private pitch = new Spring(0.62, 0.62, 90);
  private dist = new Spring(14, 14, 70);
  private look = new Spring(0, 0, 130);
  private tilt = new Spring(0, 0, 130);
  private blend = new Spring(0, 0, 22);
  private ex = new Spring(0, 0, 40);
  private ey = new Spring(0, 0, 40);
  private frame = 0;
  private last = 0;
  private dirty = true;
  private slow = 0;
  private ratio = Math.min(2, devicePixelRatio || 1);
  private gone = false;
  onFace: (radians: number) => void = () => undefined;
  /** After every drawn frame. */
  onDraw: () => void = () => undefined;

  constructor(private canvas: HTMLCanvasElement, private still: boolean) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.waveT.colorSpace = THREE.SRGBColorSpace;
    this.scene.add(this.shell, this.crowd, this.extras, this.hemi, this.sun, this.sun.target, this.lamp);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.02;
    this.sun.shadow.radius = 3;
  }

  // Public controls

  resize(w: number, h: number): void {
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.wake();
  }

  set(room: Room, looks: SeatLook[] | null): void {
    const shape = (r: Room): string => JSON.stringify([r.L, r.W, r.H, r.walls, r.floor, r.ceiling, r.windows, r.layout, r.rows, r.cols, r.teacher, r.fixes.includes('turn'), r.noise.fan > 0, r.filled]);
    const first = !this.room;
    const rebuild = first || shape(this.room!) !== shape(room);
    this.room = room;
    this.s = buildScene(room);
    this.waves = new WaveField(this.s);
    if (rebuild) this.build(first);
    this.applyFixes(first);
    if (looks) this.setLooks(looks, rebuild);
    this.wake();
  }

  theme(): void {
    this.p = palette();
    if (this.room) {
      this.build(false);
      this.applyFixes(true);
      this.setLooks(this.looks, true);
    }
    this.wake();
  }

  sentence(words: Array<{ letters: string[]; ink: number[] }>): void {
    this.words = words;
    this.board?.draw(words);
    this.wake();
  }

  ear(x: number, y: number, jump = false): void {
    if (jump || this.still || (this.ex.x === 0 && this.ey.x === 0)) {
      this.ex.jump(x);
      this.ey.jump(y);
    } else {
      this.ex.goal = x;
      this.ey.goal = y;
    }
    this.wake();
  }

  view(mode: Eye): void {
    this.mode = mode;
    this.blend.goal = mode === 'seat' ? 1 : 0;
    if (this.still) this.blend.jump(this.blend.goal);
    if (mode === 'seat') {
      this.look.jump(0);
      this.tilt.jump(0);
    }
    this.wake();
  }

  drag(dx: number, dy: number): void {
    if (this.mode === 'seat') {
      this.look.goal = Math.max(-2.4, Math.min(2.4, this.look.goal - dx * 0.0042));
      this.tilt.goal = Math.max(-0.7, Math.min(0.8, this.tilt.goal + dy * 0.0036));
      this.onFace(this.facing() - this.look.goal);
    } else {
      this.yaw.goal += dx * 0.0062;
      this.pitch.goal = Math.max(0.16, Math.min(1.45, this.pitch.goal + dy * 0.005));
    }
    this.wake();
  }

  /** Keep some of the hand's speed after letting go. */
  fling(vx: number, vy: number): void {
    if (this.still) return;
    this.drag(vx * 7, vy * 4);
  }

  zoom(by: number): void {
    const far = this.reach();
    this.dist.goal = Math.max(far * 0.45, Math.min(far * 1.5, this.dist.goal * by));
    this.wake();
  }

  /** Plan angle of a student looking straight at the teacher's wall. */
  private facing(): number {
    const t = this.s?.talker ?? { fx: 1, fy: 0 };
    return Math.atan2(-t.fy, -t.fx);
  }

  pulse(power: number): void {
    if (this.still) return;
    this.waves?.emit(power, performance.now());
    this.wake();
  }

  /** Which desk is under the pointer, or -1. */
  pick(nx: number, ny: number): number {
    if (!this.bodies || !this.heads || !this.s) return -1;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const hit = ray.intersectObjects([this.bodies, this.heads], false)[0];
    if (hit?.instanceId !== undefined) return hit.instanceId;
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.7);
    const q = ray.ray.intersectPlane(plane, new THREE.Vector3());
    if (!q) return -1;
    let best = -1;
    let d = 0.55;
    this.s.seats.forEach((seat) => {
      const r = Math.hypot(seat.x - q.x, seat.y - q.z);
      if (r < d) {
        d = r;
        best = seat.index;
      }
    });
    return best;
  }

  snapshot(): string {
    this.draw(performance.now());
    return this.canvas.toDataURL('image/png');
  }

  dispose(): void {
    this.gone = true;
    cancelAnimationFrame(this.frame);
    this.clear(this.shell);
    this.clear(this.crowd);
    this.clear(this.extras);
    this.board?.texture.dispose();
    this.waveT.dispose();
    this.markT.dispose();
    this.renderer.dispose();
    // Hand the graphics memory back at once, but only when the canvas is really gone.
    setTimeout(() => {
      if (!this.canvas.isConnected) this.renderer.forceContextLoss();
    }, 0);
  }

  // Building

  private clear(g: THREE.Group): void {
    g.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) {
        o.geometry.dispose();
        for (const m of [o.material].flat() as Array<THREE.Material & { map?: THREE.Texture | null }>) {
          if (m.map && m.map !== this.board?.texture && m.map !== this.waveT && m.map !== this.markT) m.map.dispose();
          m.dispose();
        }
      }
    });
    g.clear();
  }

  private reach(): number {
    const r = this.room!;
    // Far enough for the longest diagonal to clear the frame both ways.
    const half = Math.hypot(r.L, r.W, r.H * 0.6) / 2;
    const tan = Math.tan((18 * Math.PI) / 180);
    return Math.max(half * 0.86, half / this.camera.aspect) / tan;
  }

  private mat(color: THREE.ColorRepresentation, map?: THREE.Texture, side: THREE.Side = THREE.FrontSide): THREE.MeshLambertMaterial {
    return new THREE.MeshLambertMaterial({ color, map: map ?? null, side, shadowSide: THREE.DoubleSide });
  }

  private box(w: number, h: number, d: number, m: THREE.Material, pos: THREE.Vector3, into: THREE.Object3D = this.shell): THREE.Mesh {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    b.position.copy(pos);
    b.castShadow = true;
    b.receiveShadow = true;
    into.add(b);
    return b;
  }

  /** A wall you can see from inside the room only, with holes for windows. */
  private wall(length: number, pos: THREE.Vector3, turn: number, holes: Array<[number, number, number, number]>): THREE.Mesh {
    const { H, walls } = this.room!;
    const shape = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(length, 0), new THREE.Vector2(length, H), new THREE.Vector2(0, H)]);
    for (const [x0, y0, x1, y1] of holes) {
      shape.holes.push(new THREE.Path([new THREE.Vector2(x0, y0), new THREE.Vector2(x0, y1), new THREE.Vector2(x1, y1), new THREE.Vector2(x1, y0)]));
    }
    const m = new THREE.Mesh(new THREE.ShapeGeometry(shape), this.mat('#ffffff', wallPaint(this.p, H, walls === 'brick' || walls === 'ceramic')));
    m.position.copy(pos);
    m.rotation.y = turn;
    m.castShadow = true;
    m.receiveShadow = true;
    this.shell.add(m);
    return m;
  }

  private build(first: boolean): void {
    const r = this.room!;
    const s = this.s!;
    const { L, W, H } = r;
    const p = this.p;
    this.clear(this.shell);
    this.clear(this.crowd);
    this.clear(this.extras);
    this.grow.clear();
    this.sashes = [];
    this.fans = [];

    // Light. Day comes through the windows; at night the lamps do the work.
    this.hemi.color.set(p.dark ? '#8fa3cf' : '#ffffff');
    this.hemi.groundColor.set(p.dark ? '#34406a' : '#e3ebe4');
    this.hemi.intensity = p.dark ? 2.2 : 2.85;
    const side = r.windows.side;
    const from = side === 'left' ? -1 : 1;
    this.sun.color.set(p.dark ? '#ffd9a0' : '#fff3dc');
    this.sun.intensity = p.dark ? 0.5 : 2.3;
    this.sun.position.copy(at(L * 0.34, W / 2 + from * (W * 0.9 + 3), H + 5));
    this.sun.target.position.copy(at(L * 0.52, W * 0.5, 0));
    const c = this.sun.shadow.camera;
    const span = Math.max(L, W) * 0.95;
    Object.assign(c, { left: -span, right: span, top: span, bottom: -span, near: 0.5, far: 34 });
    c.updateProjectionMatrix();
    this.lamp.position.copy(at(L / 2, W / 2, H * 0.66));
    this.lamp.color.set('#ffe2b0');
    this.lamp.intensity = p.dark ? 17 : 0;
    this.lamp.distance = 0;

    // Floor and ceiling. The ceiling faces down, so it disappears from above.
    const floorMap = floorCovering(p, r.floor);
    floorMap.repeat.set(L / 1.2, W / 1.2);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(L, W), this.mat('#ffffff', floorMap));
    floor.rotation.x = -Math.PI / 2;
    floor.position.copy(at(L / 2, W / 2, 0));
    floor.receiveShadow = true;
    this.shell.add(floor);
    const slab = this.box(L + 0.5, 0.28, W + 0.5, this.mat(p.dark ? '#0f1730' : '#16225c'), at(L / 2, W / 2, -0.15));
    slab.castShadow = false;
    const ceilMap = r.ceiling === 'acousticTile' ? tileCeiling(p) : undefined;
    if (ceilMap) ceilMap.repeat.set(L / 0.6, W / 0.6);
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(L, W), this.mat(ceilMap ? '#ffffff' : p.upper, ceilMap));
    ceil.rotation.x = Math.PI / 2;
    ceil.position.copy(at(L / 2, W / 2, H));
    ceil.castShadow = true;
    this.shell.add(ceil);

    // Windows, sized like the plan draws them.
    const g = glazing(r);
    const sill = 1.0;
    const tall = Math.min(1.7, H - sill - 0.35);
    const run = side === 'none' ? 0 : Math.min(L * 0.88, g / tall);
    const panes = run > 0.6 ? Math.max(1, Math.round(run / 1.45)) : 0;
    const holes: Array<[number, number, number, number]> = [];
    for (let i = 0; i < panes; i++) {
      const w = run / panes;
      holes.push([L / 2 - run / 2 + i * w + 0.07, sill, L / 2 - run / 2 + (i + 1) * w - 0.07, sill + tall]);
    }
    const mirror = holes.map(([a, b, d, e]): [number, number, number, number] => [L - d, b, L - a, e]);
    this.wall(W, at(0, W, 0), Math.PI / 2, []);
    this.wall(W, at(L, 0, 0), -Math.PI / 2, []);
    this.wall(L, at(0, 0, 0), 0, side === 'left' ? holes : []);
    this.wall(L, at(L, W, 0), Math.PI, side === 'right' ? mirror : []);
    // A thin lip on top so the cut-away walls still read as walls.
    const lip = this.mat(p.dark ? '#dfe8df' : '#16225c');
    for (const [w, d, x, y] of [[L + 0.16, 0.08, L / 2, -0.04], [L + 0.16, 0.08, L / 2, W + 0.04], [0.08, W, -0.04, W / 2], [0.08, W, L + 0.04, W / 2]] as const) {
      const b = this.box(w, 0.05, d, lip, at(x, y, H + 0.02));
      b.castShadow = false;
    }

    const wy = side === 'left' ? 0 : W;
    const inward = side === 'left' ? 1 : -1;
    const frameM = this.mat(p.dark ? '#c9d4cc' : '#fdfefc');
    const glassM = new THREE.MeshBasicMaterial({ color: p.sky, transparent: true, opacity: p.dark ? 0.9 : 0.42, side: THREE.DoubleSide });
    holes.forEach(([a, b, d, e], i) => {
      const w = d - a;
      const h = e - b;
      const hinge = new THREE.Group();
      hinge.position.copy(at(a, wy, b + h / 2));
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glassM);
      pane.position.set(w / 2, 0, 0);
      hinge.add(pane);
      const f = 0.05;
      for (const [fw, fh, fx, fy] of [[w, f, w / 2, h / 2 - f / 2], [w, f, w / 2, -h / 2 + f / 2], [f, h, f / 2, 0], [f, h, w - f / 2, 0], [w, 0.03, w / 2, h * 0.12]] as const) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(fw, fh, 0.05), frameM);
        bar.position.set(fx, fy, 0);
        bar.castShadow = true;
        hinge.add(bar);
      }
      this.shell.add(hinge);
      if (i % 2 === 0) this.sashes.push({ obj: hinge, s: new Spring(0, 0, 46, 0.7) });
      hinge.userData.out = -inward;
    });
    if (panes) {
      const ledge = this.box(run, 0.05, 0.2, frameM, at(L / 2, wy + inward * 0.1, sill - 0.03));
      ledge.castShadow = false;
    }

    // Board, on the wall behind the teacher.
    this.board?.texture.dispose();
    this.board = new BoardText(p);
    this.board.draw(this.words);
    const turned = r.fixes.includes('turn');
    const boardW = Math.min(4.6, (turned ? L : W) * 0.66);
    const boardH = boardW * 0.375;
    const boardUp = Math.min(H - boardH / 2 - 0.18, 1.1 + boardH / 2);
    const boardFace = new THREE.Mesh(new THREE.PlaneGeometry(boardW, boardH), new THREE.MeshBasicMaterial({ map: this.board.texture, toneMapped: false }));
    const rim = this.box(boardW + 0.1, boardH + 0.1, 0.04, this.mat(p.dark ? '#b08d5f' : '#c69c63'), new THREE.Vector3());
    const tray = this.box(boardW * 0.9, 0.04, 0.1, this.mat(p.dark ? '#b08d5f' : '#c69c63'), new THREE.Vector3());
    const hang = new THREE.Group();
    hang.add(rim, tray, boardFace);
    rim.position.set(0, 0, 0.02);
    tray.position.set(0, -boardH / 2 - 0.05, 0.07);
    boardFace.position.set(0, 0, 0.045);
    if (turned) {
      const far = side === 'left';
      hang.position.copy(at(L / 2, far ? W : 0, boardUp));
      hang.rotation.y = far ? Math.PI : 0;
    } else {
      hang.position.copy(at(0, W / 2, boardUp));
      hang.rotation.y = Math.PI / 2;
    }
    this.shell.add(hang);
    this.hang = hang;

    // Door on the corridor side, near the back.
    const dy = side === 'right' ? 0.02 : W - 0.02;
    const door = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 2.05), this.mat(p.dark ? '#8a6a4a' : '#c58b57'));
    door.position.copy(at(L - 0.9, dy, 1.025));
    door.rotation.y = side === 'right' ? 0 : Math.PI;
    const knob = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.16), this.mat(p.ink));
    knob.position.set(side === 'right' ? -0.36 : 0.36, 0, 0.01);
    door.add(knob);
    this.shell.add(door);

    if (r.noise.fan > 0) {
      for (const f of [0.35, 0.7]) {
        const fan = new THREE.Group();
        fan.position.copy(at(L * f, W / 2, H - 0.42));
        this.box(0.05, 0.42, 0.05, frameM, new THREE.Vector3(0, 0.21, 0), fan).castShadow = false;
        const blades = new THREE.Group();
        for (let i = 0; i < 3; i++) {
          const arm = new THREE.Group();
          arm.rotation.y = (i * 2 * Math.PI) / 3;
          this.box(0.62, 0.015, 0.13, this.mat(p.dark ? '#93a1b5' : '#eef2ee'), new THREE.Vector3(0.38, 0, 0), arm).castShadow = false;
          blades.add(arm);
        }
        fan.add(blades);
        this.fans.push(blades);
        this.shell.add(fan);
      }
    }

    this.furnish(s, turned);
    this.fixtures(r, holes, wy, inward, turned);

    // Waves float at the height of a seated student.
    const [ww, wh] = [Math.round(L * 110), Math.round(W * 110)];
    this.waveC.width = ww;
    this.waveC.height = wh;
    this.waveT.dispose();
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(L, W), new THREE.MeshBasicMaterial({ map: this.waveT, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    sheet.rotation.x = -Math.PI / 2;
    sheet.position.copy(at(L / 2, W / 2, WAVE_H));
    sheet.renderOrder = 3;
    this.extras.add(sheet);
    this.wavesWere = true;

    this.ring = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.035, 10, 48), new THREE.MeshBasicMaterial({ color: p.accent, toneMapped: false }));
    this.ring.rotation.x = Math.PI / 2;
    this.extras.add(this.ring);

    if (first) {
      this.dist.jump(this.reach() * (this.still ? 1 : 1.5));
      this.dist.goal = this.reach();
      if (!this.still) this.yaw.x -= 0.5;
    } else this.dist.goal = this.reach();
    this.renderer.shadowMap.needsUpdate = true;
  }

  private furnish(s: Scene, turned: boolean): void {
    this.hidden = -1;
    const r = this.room!;
    const p = this.p;
    const n = s.seats.length;
    const t = s.talker;
    if (n) {
      const wood = this.mat(p.dark ? '#a98b66' : '#e2c79c');
      const steel = this.mat(p.dark ? '#7f8ba3' : '#5a6488');
      const shellM = this.mat(p.dark ? '#d9663f' : '#d8562c');
      const top = new THREE.InstancedMesh(new THREE.BoxGeometry(0.6, 0.035, 0.44), wood, n);
      const legs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 0.7, 0.03), steel, n * 4);
      const pan = new THREE.InstancedMesh(new THREE.BoxGeometry(0.4, 0.04, 0.38), shellM, n);
      const back = new THREE.InstancedMesh(new THREE.BoxGeometry(0.4, 0.3, 0.035), shellM, n);
      const feet = new THREE.InstancedMesh(new THREE.BoxGeometry(0.026, 0.44, 0.026), steel, n * 4);
      this.bodies = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.145, 0.32, 5, 14), this.mat('#ffffff'), n);
      this.heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.105, 20, 16), this.mat('#ffffff'), n);
      const felt = new THREE.InstancedMesh(new THREE.SphereGeometry(0.036, 10, 8), this.mat('#d9e04a'), n * 4);
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const one = new THREE.Vector3(1, 1, 1);
      s.seats.forEach((seat, i) => {
        const [dx, dy] = this.toward(seat, r, t);
        const turn = Math.atan2(-dx, -dy);
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn);
        const put = (mesh: THREE.InstancedMesh, k: number, ahead: number, aside: number, up: number): void => {
          const v = new THREE.Vector3(aside, up, -ahead).applyQuaternion(q);
          mesh.setMatrixAt(k, m.compose(v.add(at(seat.x, seat.y, 0)), q, one));
        };
        put(top, i, 0.44, 0, 0.7);
        put(pan, i, 0, 0, 0.44);
        put(back, i, -0.2, 0, 0.72);
        put(this.bodies!, i, 0.02, 0, 0.78);
        put(this.heads!, i, 0.05, 0, EYE);
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b], c) => {
          put(legs, i * 4 + c, 0.44 + b * 0.18, a * 0.27, 0.35);
          put(feet, i * 4 + c, b * 0.17, a * 0.17, 0.22);
          put(felt, i * 4 + c, b * 0.17, a * 0.17, 0.034);
        });
      });
      for (const mesh of [top, pan, back, this.bodies, this.heads]) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
      this.crowd.add(top, legs, pan, back, feet, this.bodies, this.heads, felt);
      felt.visible = r.fixes.includes('felt');
      felt.name = 'felt';
      const same = this.tones.length === n;
      if (!same) {
        this.tones = new Float32Array(n);
        this.toneGoal = new Float32Array(n);
        this.toneAt = new Float32Array(n);
      }
      this.paintCrowd();
      this.papers(s, r);
    } else {
      this.bodies = null;
      this.heads = null;
      this.marks = null;
    }

    // The teacher: standing, taller, one arm towards the class.
    const ink = this.mat(p.dark ? '#dfe8df' : '#16225c');
    const skin = this.mat(p.dark ? '#c99b7a' : '#c98f6b');
    const who = new THREE.Group();
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0): void => {
      const b = new THREE.Mesh(geo, mat);
      b.position.set(x, y, z);
      b.rotation.x = rx;
      b.castShadow = true;
      who.add(b);
    };
    add(new THREE.CapsuleGeometry(0.08, 0.68, 4, 12), ink, -0.09, 0.44, 0);
    add(new THREE.CapsuleGeometry(0.08, 0.68, 4, 12), ink, 0.09, 0.44, 0);
    add(new THREE.CapsuleGeometry(0.19, 0.42, 5, 16), this.mat(p.accent), 0, 1.12, 0);
    add(new THREE.CapsuleGeometry(0.05, 0.42, 4, 10), this.mat(p.accent), 0.25, 1.15, 0.16, -1.05);
    add(new THREE.CapsuleGeometry(0.05, 0.42, 4, 10), this.mat(p.accent), -0.24, 1.08, 0, 0);
    add(new THREE.SphereGeometry(0.12, 22, 18), skin, 0, 1.6, 0);
    add(new THREE.SphereGeometry(0.126, 22, 12, 0, 2 * Math.PI, 0, 1.45), ink, 0, 1.615, -0.012, -0.35);
    const amp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.07), ink);
    amp.position.set(0, 0.95, 0.2);
    amp.name = 'amp';
    amp.visible = r.fixes.includes('amp');
    who.add(amp);
    who.position.copy(at(t.x, t.y, 0));
    who.rotation.y = Math.atan2(t.fx, t.fy);
    this.crowd.add(who);
    if (!turned && t.x > 0.9) {
      const table = at(Math.max(0.55, t.x - 0.1), Math.min(r.W - 1, t.y + 1.7), 0.72);
      this.box(0.65, 0.04, 1.2, this.mat(p.dark ? '#a98b66' : '#d8b985'), table, this.crowd);
      this.box(0.55, 0.68, 0.05, this.mat(p.dark ? '#8a6f4f' : '#c5a26e'), table.clone().add(new THREE.Vector3(0, -0.36, 0.5)), this.crowd);
      this.box(0.55, 0.68, 0.05, this.mat(p.dark ? '#8a6f4f' : '#c5a26e'), table.clone().add(new THREE.Vector3(0, -0.36, -0.5)), this.crowd);
    }
  }

  /** A sheet of paper on every desk with that seat's score on it, in one mesh. */
  private papers(s: Scene, r: Room): void {
    const n = s.seats.length;
    const pos = new Float32Array(n * 12);
    const uv = new Float32Array(n * 8);
    const index: number[] = [];
    s.seats.forEach((seat, i) => {
      const [dx, dy] = this.toward(seat, r, s.talker);
      const c = at(seat.x + dx * 0.44, seat.y + dy * 0.44, 0.7215);
      // Readable from the back of the room, whichever way the desk points.
      const [ax, az] = [dx, dy];
      const [bx, bz] = [-dy, dx];
      const [hw, hh] = [0.19, 0.165];
      const [u, v] = [(i % 8) / 8, 1 - (Math.floor(i / 8) + 1) / 8];
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], k) => {
        pos.set([c.x + bx * a * hw + ax * b * hh, c.y, c.z + bz * a * hw + az * b * hh], i * 12 + k * 3);
        uv.set([u + (a > 0 ? 1 / 8 : 0), v + (b > 0 ? 1 / 8 : 0)], i * 8 + k * 2);
      });
      index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(index);
    this.markT.colorSpace = THREE.SRGBColorSpace;
    this.markT.anisotropy = 8;
    this.marks = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: this.markT, toneMapped: false, side: THREE.DoubleSide }));
    this.crowd.add(this.marks);
    this.score();
  }

  private score(): void {
    const x = this.markC.getContext('2d');
    if (!x || !this.s) return;
    if (this.markC.width !== 1024) {
      this.markC.width = 1024;
      this.markC.height = 1024;
    }
    x.clearRect(0, 0, 1024, 1024);
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.font = '760 74px "Libre Franklin Variable", sans-serif';
    this.s.seats.forEach((_, i) => {
      const l = this.looks[i];
      const [cx, cy] = [(i % 8) * 128, Math.floor(i / 8) * 128];
      x.fillStyle = l?.inEarshot ? '#14226a' : '#fdfefc';
      x.fillRect(cx, cy, 128, 128);
      x.fillStyle = l?.inEarshot ? '#fdfefc' : '#14226a';
      if (l) x.fillText(String(Math.round(l.words * 100)), cx + 64, cy + 68);
    });
    this.markT.needsUpdate = true;
  }

  /** Screen position above a student, for labels drawn in HTML. */
  above(i: number): { x: number; y: number } | null {
    const seat = this.s?.seats[i];
    if (!seat) return null;
    const v = at(seat.x, seat.y, EYE + 0.24).project(this.camera);
    if (v.z > 1) return null;
    const { clientWidth: w, clientHeight: h } = this.canvas;
    return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h };
  }

  /** Which way a student faces: the teacher's wall, or the middle of a horseshoe. */
  private toward(seat: Seat, r: Room, t: Scene['talker']): [number, number] {
    if (r.layout === 'horseshoe') {
      const dx = r.L * 0.42 - seat.x;
      const dy = r.W / 2 - seat.y;
      const d = Math.hypot(dx, dy) || 1;
      return Math.abs(dy) > Math.abs(dx) * 0.8 ? [0, Math.sign(dy)] : [dx / d < 0 ? -1 : 1, 0];
    }
    if (r.layout === 'groups') {
      const side = (seat.place - 1) % 4 < 2 ? -1 : 1;
      return [t.fx ? -side : 0, t.fy ? -side : 0].map((v) => (v === 0 ? 0 : v)) as [number, number];
    }
    return [-t.fx, -t.fy];
  }

  private fixtures(r: Room, holes: Array<[number, number, number, number]>, wy: number, inward: number, turned: boolean): void {
    const { L, W, H } = r;
    const p = this.p;
    const on = (id: Room['fixes'][number]): number => (r.fixes.includes(id) ? 1 : 0);
    const reg = (id: string, obj: THREE.Object3D, axis: 'x' | 'y' | 'z' | 'drop', base = 0): void => {
      this.grow.set(id + this.grow.size, { obj, axis, s: new Spring(on(id as never), on(id as never), 30, 0.82), base });
      obj.userData.fix = id;
      this.shell.add(obj);
    };

    // Curtains: a real wave in the cloth, drawn from the side.
    const cloth = this.mat(p.dark ? '#d86c46' : '#d8572e');
    for (const [a, b, d, e] of holes) {
      const w = d - a + 0.12;
      const h = e - b + 0.3;
      const geo = new THREE.PlaneGeometry(w, h, 126, 1);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin((pos.getX(i) / w) * Math.PI * 14) * 0.045);
      geo.translate(w / 2, 0, 0);
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, cloth);
      m.castShadow = true;
      m.receiveShadow = true;
      // Cloth faces into the room, so it never blocks the model from outside.
      m.rotation.y = inward > 0 ? 0 : Math.PI;
      m.position.copy(at(inward > 0 ? a - 0.06 : d + 0.06, wy + inward * 0.14, b + h / 2 - 0.1));
      reg('curtains', m, 'x');
    }
    const corkH = Math.min(1.7, H * 0.55);
    const corkW = Math.min(W * 0.9, corkArea(r) / corkH);
    const corkMap = corkBoard();
    corkMap.repeat.set(corkW / 1.2, corkH / 1.2);
    const cork = new THREE.Mesh(new THREE.PlaneGeometry(corkW, corkH), this.mat('#ffffff', corkMap));
    cork.rotation.y = -Math.PI / 2;
    cork.receiveShadow = true;
    cork.position.copy(at(L - 0.04, W / 2, 1.55));
    reg('cork', cork, 'y');
    // A few papers pinned up, small enough to leave most of it bare.
    for (let i = 0; i < 5; i++) {
      const note = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.29), this.mat(['#fdfefc', '#f3d9a4', '#cfe3da', '#fdfefc', '#f1c1ac'][i]));
      note.position.set(-1.6 + i * 0.8 + (i % 2) * 0.1, [0.2, -0.12, 0.28, -0.2, 0.1][i], 0.012);
      cork.add(note);
    }

    const rw = Math.min(W * 0.62, 4.2);
    const rl = rugArea(r) / rw;
    const rug = new THREE.Mesh(new THREE.BoxGeometry(rl, 0.03, rw), this.mat(p.dark ? '#3f6f8a' : '#4d7f98'));
    rug.receiveShadow = true;
    rug.position.copy(turned ? at(L / 2, wy === 0 ? W - 0.5 - rl / 2 : 0.5 + rl / 2, 0.016) : at(0.5 + rl / 2, W / 2, 0.016));
    if (turned) rug.rotation.y = Math.PI / 2;
    const border = new THREE.Mesh(new THREE.BoxGeometry(rl - 0.3, 0.032, rw - 0.3), this.mat(p.dark ? '#2b4f66' : '#cfe0df'));
    border.receiveShadow = true;
    const inner = new THREE.Mesh(new THREE.BoxGeometry(rl - 0.42, 0.034, rw - 0.42), this.mat(p.dark ? '#3f6f8a' : '#4d7f98'));
    inner.receiveShadow = true;
    rug.add(border, inner);
    reg('rug', rug, 'x');

    const cells = Math.round(panelArea(r) / 1.44);
    const cols = Math.max(1, Math.ceil(Math.sqrt((cells * L) / W)));
    const rows = Math.ceil(cells / cols);
    const soft = this.mat(p.dark ? '#c9d4cc' : '#fbfcfa');
    for (let i = 0; i < cells; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.06, 1.2), soft);
      b.position.copy(at(((i % cols) + 0.5) * (L / cols), (Math.floor(i / cols) + 0.5) * (W / rows), H - 0.16));
      reg('panels', b, 'drop', H - 0.16);
    }
    const tiles = tileCeiling(p);
    tiles.repeat.set(L / 0.6, W / 0.6);
    const grid = new THREE.Mesh(new THREE.PlaneGeometry(L - 0.1, W - 0.1), this.mat('#ffffff', tiles));
    grid.rotation.x = Math.PI / 2;
    grid.position.copy(at(L / 2, W / 2, H - 0.05));
    reg('tiles', grid, 'drop', H - 0.05);
  }

  private applyFixes(jump: boolean): void {
    const r = this.room!;
    const quick = jump || this.still;
    this.grow.forEach((g) => {
      g.s.goal = r.fixes.includes(g.obj.userData.fix as never) ? 1 : 0;
      if (quick) g.s.jump(g.s.goal);
    });
    const open = r.windows.open && !r.fixes.includes('windows');
    this.sashes.forEach((q) => {
      q.s.goal = open ? 1 : 0;
      if (quick) q.s.jump(q.s.goal);
    });
    this.crowd.traverse((o) => {
      if (o.name === 'felt') o.visible = r.fixes.includes('felt');
      if (o.name === 'amp') o.visible = r.fixes.includes('amp');
    });
    this.renderer.shadowMap.needsUpdate = true;
  }

  /** New results spread through the class at the pace sound would, slowed down. */
  private setLooks(looks: SeatLook[], jump: boolean): void {
    this.looks = looks;
    this.score();
    if (!this.s || looks.length !== this.tones.length) return;
    const now = performance.now();
    looks.forEach((l, i) => {
      const seat = this.s!.seats[i];
      this.toneGoal[i] = seatTone(l.words, l.inEarshot) / 100;
      this.toneAt[i] = now + (jump || this.still ? 0 : Math.hypot(seat.x - this.s!.talker.x, seat.y - this.s!.talker.y) * 55);
      if (jump || this.still) this.tones[i] = this.toneGoal[i];
    });
    this.paintCrowd();
  }

  private paintCrowd(): void {
    if (!this.bodies || !this.heads) return;
    const low = new THREE.Color(this.p.dark ? '#5f8580' : '#f7faf6');
    const high = new THREE.Color(this.p.dark ? '#f3f7f1' : '#14226a');
    const c = new THREE.Color();
    for (let i = 0; i < this.tones.length; i++) {
      // Straight mixing happens in linear light, which would wash the dark end out.
      const t = this.tones[i];
      c.copy(low).lerp(high, t > 0.6 ? 1 - (1 - t) ** 2.4 : t * 0.35);
      this.bodies.setColorAt(i, c);
      this.heads.setColorAt(i, c);
    }
    if (this.bodies.instanceColor) this.bodies.instanceColor.needsUpdate = true;
    if (this.heads.instanceColor) this.heads.instanceColor.needsUpdate = true;
  }

  // Drawing

  /** Stop drawing while nobody can see it. */
  show(on: boolean): void {
    this.seen = on;
    if (on) this.wake();
  }
  private seen = true;

  wake(): void {
    this.dirty = true;
    if (!this.frame && !this.gone && this.seen) {
      this.last = performance.now();
      this.frame = requestAnimationFrame(this.tick);
    }
  }

  private tick = (now: number): void => {
    this.frame = 0;
    if (this.gone) return;
    const gap = now - this.last;
    this.last = now;
    const moving = this.step(Math.min(0.05, gap / 1000), now);
    if (moving || this.dirty) {
      this.dirty = false;
      this.draw(now);
      // Trade sharpness for smoothness on weaker machines.
      this.slow = gap > 30 && gap < 200 ? this.slow + 1 : Math.max(0, this.slow - 1);
      if (this.slow > 24 && this.ratio > 1) {
        this.ratio = Math.max(1, this.ratio - 0.5);
        this.slow = 0;
        this.renderer.setPixelRatio(this.ratio);
      }
    }
    if (moving && this.seen) this.frame = requestAnimationFrame(this.tick);
  };

  private step(dt: number, now: number): boolean {
    let moving = false;
    const n = Math.max(1, Math.ceil(dt / 0.008));
    for (let i = 0; i < n; i++) {
      for (const s of [this.yaw, this.pitch, this.dist, this.look, this.tilt, this.blend, this.ex, this.ey]) moving = s.step(dt / n) || moving;
      let cast = false;
      this.grow.forEach((g) => (cast = g.s.step(dt / n) || cast));
      this.sashes.forEach((q) => (cast = q.s.step(dt / n) || cast));
      if (cast) {
        moving = true;
        this.renderer.shadowMap.needsUpdate = true;
      }
    }
    let tint = false;
    for (let i = 0; i < this.tones.length; i++) {
      const d = this.toneGoal[i] - this.tones[i];
      if (Math.abs(d) < 0.003) {
        this.tones[i] = this.toneGoal[i];
        continue;
      }
      moving = true;
      if (now >= this.toneAt[i]) {
        this.tones[i] += d * Math.min(1, dt * 9);
        tint = true;
      }
    }
    if (tint) this.paintCrowd();
    if (this.fans.length && !this.still) {
      const speed = [0, 2.4, 4.2, 6.4][this.room!.noise.fan] * (this.room!.fixes.includes('fan') ? 0.4 : 1);
      this.fans.forEach((f) => (f.rotation.y += speed * dt));
      moving = true;
    }
    if (this.waves?.busy) moving = true;
    return moving;
  }

  private draw(now: number): void {
    const r = this.room;
    const s = this.s;
    if (!r || !s) return;
    this.grow.forEach((g) => {
      const v = Math.max(0.0001, g.s.x);
      g.obj.visible = g.s.x > 0.01;
      if (g.axis === 'drop') g.obj.position.y = g.base + (1 - v) * 1.1;
      else g.obj.scale[g.axis] = v;
    });
    this.sashes.forEach((q) => (q.obj.rotation.y = q.s.x * 0.85 * (q.obj.userData.out as number)));

    if (this.waves && this.waveX && (this.waves.busy || this.wavesWere)) {
      this.waveX.clearRect(0, 0, this.waveC.width, this.waveC.height);
      const rgb = this.p.dark ? '244 247 240' : '22 34 92';
      this.waves.draw(this.waveX, { k: 110, to: (x, y) => [x * 110, y * 110] }, rgb, now, this.mode === 'seat' ? 2.4 : 2);
      this.waveT.needsUpdate = true;
      this.wavesWere = this.waves.busy;
    }

    // The camera travels between the model and the seat along one smooth path.
    const b = this.blend.x;
    const e = b * b * (3 - 2 * b);
    const mid = at(r.L / 2, r.W / 2, r.H * 0.04);
    const cp = Math.cos(this.pitch.x);
    const out = new THREE.Vector3(Math.cos(this.yaw.x) * cp, Math.sin(this.pitch.x), Math.sin(this.yaw.x) * cp).multiplyScalar(this.dist.x).add(mid);
    const eye = at(this.ex.x, this.ey.x, EYE + 0.06);
    const f = this.facing() - this.look.x;
    const aim = new THREE.Vector3(Math.cos(f) * Math.cos(this.tilt.x), Math.sin(this.tilt.x) + 0.06, Math.sin(f) * Math.cos(this.tilt.x)).add(eye);
    this.camera.position.lerpVectors(out, eye, e);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(mid.lerp(aim, Math.min(1, e * 1.25)));
    this.camera.fov = 36 + e * (this.camera.aspect < 1 ? 42 : 24);
    this.camera.updateProjectionMatrix();

    // Seen from behind, the board would hide the class it belongs to.
    if (this.hang) {
      const front = new THREE.Vector3(0, 0, 1).applyQuaternion(this.hang.quaternion);
      this.hang.visible = front.dot(this.camera.position.clone().sub(this.hang.position)) > 0;
    }

    // The student you become steps out of the way.
    const me = this.nearest();
    this.hide(me, e > 0.55);
    this.ring.visible = e < 0.75 && s.seats.length > 0;
    this.ring.position.copy(at(this.ex.x, this.ey.x, 0.05));
    this.renderer.render(this.scene, this.camera);
    this.onDraw();
  }

  private nearest(): number {
    let best = -1;
    let d = 0.7;
    this.s?.seats.forEach((q) => {
      const v = Math.hypot(q.x - this.ex.x, q.y - this.ey.x);
      if (v < d) {
        d = v;
        best = q.index;
      }
    });
    return best;
  }

  private hidden = -1;
  private hiddenAt: [THREE.Matrix4, THREE.Matrix4] = [new THREE.Matrix4(), new THREE.Matrix4()];
  private hide(i: number, on: boolean): void {
    if (!this.bodies || !this.heads) return;
    const want = on ? i : -1;
    if (want === this.hidden) return;
    if (this.hidden >= 0 && this.hidden < this.bodies.count) {
      this.bodies.setMatrixAt(this.hidden, this.hiddenAt[0]);
      this.heads.setMatrixAt(this.hidden, this.hiddenAt[1]);
    }
    if (want >= 0) {
      this.bodies.getMatrixAt(want, this.hiddenAt[0]);
      this.heads.getMatrixAt(want, this.hiddenAt[1]);
      const none = new THREE.Matrix4().makeScale(0, 0, 0);
      this.bodies.setMatrixAt(want, none);
      this.heads.setMatrixAt(want, none);
    }
    this.hidden = want;
    this.bodies.instanceMatrix.needsUpdate = true;
    this.heads.instanceMatrix.needsUpdate = true;
  }
}
