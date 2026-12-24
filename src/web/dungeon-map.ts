// The map of a dungeon's run, in its panel (app.ts loads this file when one is opened): the game's own map picture with
// the way walked, numbered and coloured pulls, what's left standing, and the run played back. Seen from above, or in 3D
// over the dungeon's real floors (WebGL; the floors are only loaded for that).
import type { DungeonFloors } from '../shared/types.d.ts';

type Point = [number, number, number]; // yards east and south of the picture's corner, and height
export interface Dot { at: Point; boss: boolean; name: string }
export interface MapPull { at: number; boss: string; dots: Dot[]; gold: number; secs: number; text: string }
export interface MapStop { at: number; where: Point; name: string; quests: string }
export interface MapRun {
  size: [number, number];
  picture: string;
  /** where the way passes over itself, the map in parts: where on the way each starts, and its picture (one: all of it) */
  parts: { from: number; picture: string }[];
  way: Point[];
  /** seconds walked at each point of the way */
  walked: number[];
  /** how many times longer than on paper all of it takes; it plays that much faster */
  pace: number;
  pulls: MapPull[];
  left: { dots: Dot[]; text: string }[];
  stops: MapStop[];
  floors: () => Promise<DungeonFloors>;
  money: (copper: number) => string;
}
export interface MapEvents {
  /** the run reached a time: which pulls are done, and which is on (-1: walking) */
  time: (done: (pull: number) => boolean, now: number, playing: boolean) => void;
  /** a pull is pointed at (-1: none), or clicked */
  point: (pull: number) => void;
  pick: (pull: number) => void;
}
export interface DungeonMapView { full: (on: boolean) => void; go: (pull: number) => void; point: (pull: number) => void }

export const pullColor = (i: number, light = 62, alpha = 1): string => `hsl(${(i * 47 + 8) % 360} 78% ${light}% / ${alpha})`;
export const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const PLAY = 'M4 2l12 7-12 7z', PAUSE = 'M3 2h4v14H3zM11 2h4v14h-4z';
const WALKING = 10, FIGHTING = 30; // times as fast as the run is on paper
const CLOSE = 170, GLIDE = 0.22; // while it plays the camera stays over the group: from this many yards, once it has glided there (seconds)
const LENS = 0.46; // half the camera's angle
const TILTED = 0.95, ABOVE = Math.PI / 2 - 0.0001;
const STOREY = 9; // yards up or down that are still the same floor
const NEAREST = 35, FARTHEST = 1600; // yards from the camera to what it looks at

export function showDungeonMap(box: HTMLElement, run: MapRun, on: MapEvents): DungeonMapView {
  box.innerHTML = `<div class="dm-view"><canvas class="dm-gl"></canvas><canvas class="dm-over" tabindex="0" aria-label="Map of the run: drag to move, scroll to zoom"></canvas>
      <div class="seg dm-views" role="group" aria-label="View"><button data-view="map" aria-pressed="true">Map</button><button data-view="3d" aria-pressed="false">3D</button></div>
      ${run.parts.length > 1 ? `<div class="seg dm-parts" role="group" aria-label="Part of the run"><span>Part</span>${run.parts.map((_, i) => `<button data-part="${i}" aria-pressed="${!i}" aria-label="Part ${i + 1}">${i + 1}</button>`).join('')}</div>` : ''}
      <div class="rzoom dm-zoom"><button data-step="0.7" aria-label="Zoom in">+</button><button data-step="1.43" aria-label="Zoom out">−</button></div>
      <div class="dm-tip" hidden></div></div>
    <div class="rplay"><button class="rbtn" aria-label="Play the run"><svg width="16" height="16" viewBox="0 0 18 18" fill="currentColor"><path d="${PLAY}"/></svg></button>
      <button class="rbtn" data-reset aria-label="Back to the start" title="Back to the start"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8a4.5 4.5 0 1 0 1.4-3.3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M2.2 2.2v4h4z"/></svg></button>
      <input type="range" min="0" max="1000" value="0" aria-label="Time in the run"><span class="rtime dm-now"></span></div>`;
  const el = <T extends Element>(s: string): T => box.querySelector<T>(s)!;
  const view = el<HTMLElement>('.dm-view'), over = el<HTMLCanvasElement>('.dm-over'), glCanvas = el<HTMLCanvasElement>('.dm-gl'), tip = el<HTMLElement>('.dm-tip');
  const slider = el<HTMLInputElement>('input'), playButton = el<HTMLElement>('.rbtn'), nowText = el<HTMLElement>('.dm-now'), ctx = over.getContext('2d')!, lines = document.createElement('canvas');
  const { way, walked, pulls } = run;
  const mean = (list: number[]): number => list.reduce((s, v) => s + v, 0) / Math.max(1, list.length);

  // When each pull starts, and the way from pull to pull: out of the middle of one, along the floors between them, into the
  // middle of the next. [the place, when the group is there]; it stands still while it fights.
  let spent = 0;
  const starts = pulls.map((p) => { const s = spent + walked[p.at]!; spent += p.secs; return s; });
  const end = spent + walked[walked.length - 1]!;
  const flat2 = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
  // The part each place of the way is in, and the one on show (from above only: 3D shows them all).
  const partAt = (i: number): number => Math.max(0, run.parts.findLastIndex((p) => i >= p.from));
  let part = 0;
  const here = (i: number): boolean => !flat || partAt(i) === part;
  // A pack left standing is on the part whose way comes closest on its own floor; one on a floor over or under the way that
  // the run never comes to is on none (-1).
  const leftPart = run.left.map(({ dots: [d] }) => {
    if (!d) return -1;
    const z = d.at[2], floors = way.map((p) => Math.abs(p[2] - z)), aside = way.map((p) => flat2(p, d.at));
    const near = way.reduce((best, _, i) => { const far = aside[i]! + 6 * Math.max(0, floors[i]! - STOREY); return far < best[1] ? [i, far] as const : best; }, [0, Infinity] as readonly [number, number])[0];
    return floors[near]! > STOREY * 1.5 && aside.some((a) => a < 34) ? -1 : partAt(near);
  });
  const middles = pulls.map((p): Point => { const at = p.dots.length ? p.dots.map((d) => d.at) : [way[p.at]!]; return [mean(at.map((q) => q[0])), mean(at.map((q) => q[1])), mean(at.map((q) => q[2]))]; });
  // How far around its middle a pull reaches, with some room: the floor's way only counts outside it.
  const wide = pulls.map((p, i) => 7 + p.dots.reduce((m, d) => Math.max(m, flat2(d.at, middles[i]!)), 0));
  // One beside the way is passed in a bend, not walked into and back out of.
  const run2 = [0], aside = pulls.map((p, i) => flat2(middles[i]!, way[p.at]!));
  for (let i = 1; i < way.length; i++) run2.push(run2[i - 1]! + flat2(way[i]!, way[i - 1]!));
  const track: [Point, number, number][] = [[way[0]!, 0, 0]];
  for (let i = 0; i <= pulls.length; i++) {
    const last = i === pulls.length, from = i ? pulls[i - 1]!.at : 0, to = last ? way.length - 1 : pulls[i]!.at;
    let a = from + 1, b = to;
    if (i) while (a <= b && (flat2(way[a]!, middles[i - 1]!) < wide[i - 1]! || run2[a]! - run2[from]! < aside[i - 1]!)) a++;
    if (!last) while (b >= a && (flat2(way[b]!, middles[i]!) < wide[i]! || run2[to]! - run2[b]! < aside[i]!)) b--;
    const leg = [track[track.length - 1]![0], ...way.slice(a, b + 1), ...(last ? [] : [middles[i]!])], partOf = (k: number): number => partAt(k > b - a + 1 ? to : a + k - 1), off = i ? starts[i - 1]! + pulls[i - 1]!.secs : 0, on = last ? end : starts[i]!;
    const long = leg.reduce((t, p, k) => t + (k ? flat2(p, leg[k - 1]!) : 0), 0);
    let gone = 0;
    leg.forEach((p, k) => { if (k) { gone += flat2(p, leg[k - 1]!); track.push([p, off + (long ? gone / long : 1) * (on - off), partOf(k)]); } });
    if (!last) track.push([middles[i]!, on + pulls[i]!.secs, partAt(pulls[i]!.at)]);
  }
  /** Where the run is at a time: [a place on the way, how far to the next]. */
  const place = (time: number): [number, number] => {
    let a = 0, b = track.length - 1;
    while (a < b - 1) { const m = (a + b) >> 1; if (track[m]![1] <= time) a = m; else b = m; }
    return [a, Math.max(0, Math.min(1, (time - track[a]![1]) / Math.max(0.01, track[b]![1] - track[a]![1])))];
  };

  /* ---- camera: looks at (x, y, z) from `far` yards, turned by yaw, tilted by pitch; x east, y south, z up ---- */
  const heights = way.map((p) => p[2]).sort((a, b) => a - b), middle = heights[heights.length >> 1]!;
  const cam = { x: 0, y: 0, z: 0, yaw: 0, pitch: ABOVE, far: 400 };
  let follow = false, nearing = false, off: Point = [0, 0, 0]; // over the group, still coming closer, and how far off it yet
  let W = 1, H = 1, dpr = 1, flat = true, matrix = new Float32Array(16);
  const times = (a: number[], b: number[]): Float32Array<ArrayBuffer> => {
    const out = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r]! += a[k * 4 + r]! * b[c * 4 + k]!;
    return out;
  };
  const aim = (): void => {
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    const right = [cy, sy, 0], back = [-sy * cp, cy * cp, sp], up = [sy * sp, -cy * sp, cp];
    const eye = [cam.x + back[0]! * cam.far, cam.y + back[1]! * cam.far, cam.z + back[2]! * cam.far], off = (v: number[]): number => -(v[0]! * eye[0]! + v[1]! * eye[1]! + v[2]! * eye[2]!);
    const look = [right[0]!, up[0]!, back[0]!, 0, right[1]!, up[1]!, back[1]!, 0, right[2]!, up[2]!, back[2]!, 0, off(right), off(up), off(back), 1];
    const f = 1 / Math.tan(LENS), near = Math.max(1, cam.far * 0.05), farthest = cam.far * 6;
    matrix = times([(f * H) / W, 0, 0, 0, 0, f, 0, 0, 0, 0, (farthest + near) / (near - farthest), -1, 0, 0, (2 * farthest * near) / (near - farthest), 0], look);
  };
  /** Where a point is on the screen, and how far from the camera. */
  const put = (x: number, y: number, z: number): Point => {
    const h = flat ? 0 : z, m = matrix, w = m[3]! * x + m[7]! * y + m[11]! * h + m[15]!;
    return [((m[0]! * x + m[4]! * y + m[8]! * h + m[12]!) / w) * (W / 2) + W / 2, H / 2 - ((m[1]! * x + m[5]! * y + m[9]! * h + m[13]!) / w) * (H / 2), w];
  };
  const zoom = (by: number): void => { nearing = false; cam.far = Math.max(NEAREST, Math.min(FARTHEST, cam.far * by)); dirty = true; };
  const pan = (dx: number, dy: number): void => {
    const k = (cam.far * 2 * Math.tan(LENS)) / H, c = Math.cos(cam.yaw), s = Math.sin(cam.yaw), q = dy / Math.max(0.35, Math.sin(cam.pitch));
    cam.x -= (dx * c - q * s) * k; cam.y -= (dx * s + q * c) * k; dirty = true;
  };
  const fit = (): void => {
    const all = [...way.filter((_, i) => here(i)), ...pulls.filter((p) => here(p.at)).flatMap((p) => p.dots.map((d) => d.at))];
    cam.x = mean(all.map((p) => p[0])); cam.y = mean(all.map((p) => p[1])); cam.z = flat ? 0 : middle; cam.far = 400;
    for (let k = 0; k < 14; k++) {
      aim();
      const q = all.map((p) => put(...p)), xs = q.map((p) => p[0]), ys = q.map((p) => p[1]);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], [left, right, top, bottom] = [22, W - 22, run.parts.length < 2 ? 48 : W < 560 ? 104 : 70, H - 24]; // clear of the switches
      pan((left + right) / 2 - (x0 + x1) / 2, (top + bottom) / 2 - (y0 + y1) / 2);
      cam.far = Math.min(FARTHEST, cam.far * Math.max((x1 - x0) / (right - left), (y1 - y0) / (bottom - top)) ** 0.8);
    }
    dirty = true;
  };

  /* ---- the picture, and the floors it's laid over in 3D ---- */
  const load = (src: string, then?: (image: HTMLImageElement) => void): HTMLImageElement => { const image = new Image(); image.onload = () => { then?.(image); dirty = true; }; image.src = src; return image; };
  /** Packs left standing in rooms a part's picture doesn't show aren't shown on it either. */
  const roomless = (k: number) => (image: HTMLImageElement): void => {
    const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
    if (!x) return;
    [c.width, c.height] = [Math.ceil(image.naturalWidth / 4), Math.ceil(image.naturalHeight / 4)];
    x.drawImage(image, 0, 0, c.width, c.height);
    const { data } = x.getImageData(0, 0, c.width, c.height);
    run.left.forEach((l, i) => { if (leftPart[i] === k && !l.dots.some(({ at }) => (data[(Math.floor((at[1] / run.size[1]) * c.height) * c.width + Math.floor((at[0] / run.size[0]) * c.width)) * 4 + 3] ?? 0) > 60)) leftPart[i] = -1; });
  };
  let picture: HTMLImageElement | null = null; // of everything, for 3D
  const pictures: HTMLImageElement[] = [];
  let draw3d: (() => void) | null = null;
  const build3d = async (): Promise<void> => {
    const [[low, packed]] = await Promise.all([run.floors(), (picture ??= load(run.picture)).decode()]);
    const gl = glCanvas.getContext('webgl', { antialias: true, alpha: true });
    if (!gl) throw new Error('no WebGL');
    const raw = new Int16Array(Uint8Array.from(atob(packed), (c) => c.charCodeAt(0)).buffer), count = raw.length / 3;
    // A square yard of floor each, its corners shared with neighbours at the same height, and a low wall where none is.
    const cells = new Map<number, number[]>(), key = (x: number, y: number): number => x * 8192 + y;
    for (let i = 0; i < count; i++) { const k = key(raw[i * 3]!, raw[i * 3 + 1]!), z = low + raw[i * 3 + 2]! / 20, list = cells.get(k); if (list) list.push(z); else cells.set(k, [z]); }
    const floorBy = (x: number, y: number, z: number): number | null => {
      let best: number | null = null;
      for (const v of cells.get(key(x, y)) ?? []) if (Math.abs(v - z) < 1.7 && (best === null || Math.abs(v - z) < Math.abs(best - z))) best = v;
      return best;
    };
    let data = new Float32Array(count * 24), n = 0;
    const quad = (a: Point, b: Point, c: Point, d: Point, light: number): void => {
      if (n + 24 > data.length) { const more = new Float32Array(data.length * 2); more.set(data); data = more; }
      for (const p of [a, b, c, a, c, d]) { data[n++] = p[0]; data[n++] = p[1]; data[n++] = p[2]; data[n++] = light; }
    };
    const WALL = 1.8, wall = (a: Point, b: Point, light: number): void => quad(a, b, [b[0], b[1], b[2] + WALL], [a[0], a[1], a[2] + WALL], light);
    for (let i = 0; i < count; i++) {
      const x = raw[i * 3]!, y = raw[i * 3 + 1]!, z = low + raw[i * 3 + 2]! / 20, by: (number | null)[] = [];
      for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) by.push(floorBy(x + dx, y + dy, z));
      const corner = (...of: number[]): number => mean([z, ...of.flatMap((k) => by[k] ?? [])]);
      const nw: Point = [x, y, corner(0, 1, 3)], ne: Point = [x + 1, y, corner(1, 2, 5)], se: Point = [x + 1, y + 1, corner(5, 7, 8)], sw: Point = [x, y + 1, corner(3, 6, 7)];
      quad(nw, ne, se, sw, 1.12 + (nw[2] + ne[2] - se[2] - sw[2]) * 0.18 + (nw[2] + sw[2] - ne[2] - se[2]) * 0.12);
      if (by[1] === null) wall(nw, ne, 0.8);
      if (by[7] === null) wall(sw, se, 0.6);
      if (by[3] === null) wall(nw, sw, 0.7);
      if (by[5] === null) wall(ne, se, 0.55);
    }
    const floors = n / 4, [w, h] = run.size, ground = Math.min(...heights) - 9;
    quad([0, 0, ground], [w, 0, ground], [w, h, ground], [0, h, ground], 0.42);
    const shader = (type: number, source: string): WebGLShader => { const s = gl.createShader(type)!; gl.shaderSource(s, source); gl.compileShader(s); return s; };
    const program = gl.createProgram();
    gl.attachShader(program, shader(gl.VERTEX_SHADER, 'attribute vec4 p;uniform mat4 m;uniform vec2 size;varying vec2 u;varying float l;void main(){gl_Position=m*vec4(p.xyz,1.);u=p.xy/size;l=p.w;}'));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, 'precision mediump float;varying vec2 u;varying float l;uniform sampler2D t;void main(){vec4 c=texture2D(t,u);if(l<.48&&c.a<.5)discard;gl_FragColor=vec4(pow(mix(vec3(.2,.22,.24),c.rgb,c.a),vec3(.8))*l,1.);}'));
    gl.linkProgram(program); gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, n), gl.STATIC_DRAW);
    const p = gl.getAttribLocation(program, 'p');
    gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 4, gl.FLOAT, false, 0, 0); gl.enable(gl.DEPTH_TEST);
    gl.uniform2f(gl.getUniformLocation(program, 'size'), w, h);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const m = gl.getUniformLocation(program, 'm');
    draw3d = () => {
      gl.viewport(0, 0, glCanvas.width, glCanvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniformMatrix4fv(m, false, matrix); gl.drawArrays(gl.TRIANGLES, floors, 6); gl.drawArrays(gl.TRIANGLES, 0, floors);
    };
  };

  /* ---- drawing ---- */
  type Hit = { x: number; y: number; r: number; pull: number; title: string; text: string; of?: MapPull | undefined; part?: number };
  let full = false, now = 0, playing = false, pointed = -1, dirty = true, hits: Hit[] = [], areas: (Path2D | null)[] = [];
  const hull = (points: [number, number][]): [number, number][] => {
    const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    if (p.length < 3) return p;
    const half = (list: [number, number][]): [number, number][] => {
      const h: [number, number][] = [];
      for (const q of list) {
        for (let a = h[h.length - 2], b = h[h.length - 1]; a && b && (b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) <= 0; a = h[h.length - 2], b = h[h.length - 1]) h.pop();
        h.push(q);
      }
      h.pop();
      return h;
    };
    return [...half(p), ...half(p.reverse())];
  };
  /** A pull's area on the screen: around all its mobs, `r` pixels beyond them, with round corners. */
  const areaOf = (points: [number, number][], r: number): Path2D => {
    let h = hull(points);
    const turn = h.reduce((s, p, i) => { const q = h[(i + 1) % h.length]!; return s + p[0] * q[1] - q[0] * p[1]; }, 0), path = new Path2D();
    if (turn < 0) h = h.reverse();
    if (h.length === 1 || h.every((p) => Math.hypot(p[0] - h[0]![0], p[1] - h[0]![1]) < 0.5)) path.arc(h[0]![0], h[0]![1], r, 0, 2 * Math.PI);
    else h.forEach((p, i) => {
      const from = h[(i + h.length - 1) % h.length]!, to = h[(i + 1) % h.length]!, side = (a: [number, number], b: [number, number]): number => Math.atan2(a[0] - b[0], b[1] - a[1]);
      path.arc(p[0], p[1], r, side(from, p), side(p, to));
    });
    path.closePath();
    return path;
  };
  const label = (text: string, x: number, y: number, color: string, align: CanvasTextAlign = 'left'): void => {
    ctx.font = '600 13px system-ui,sans-serif'; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.lineWidth = 4;
    ctx.strokeStyle = '#0b0e10e8'; ctx.strokeText(text, x, y); ctx.fillStyle = color; ctx.fillText(text, x, y);
  };
  const seen = (p: Point): boolean => p[2] > cam.far * 0.06 && p[0] > -30 && p[1] > -30 && p[0] < W + 30 && p[1] < H + 30;
  const draw = (): void => {
    dirty = false;
    aim();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H); ctx.lineJoin = ctx.lineCap = 'round';
    glCanvas.hidden = flat;
    if (!flat) draw3d?.();
    else if ((pictures[part] ??= load(run.parts[part]!.picture, roomless(part))).naturalWidth) { const a = put(0, 0, 0), b = put(run.size[0], run.size[1], 0); ctx.drawImage(pictures[part]!, a[0], a[1], b[0] - a[0], b[1] - a[1]); }
    hits = [];
    const scale = Math.max(0.75, Math.min(2.6, (H / cam.far) * 0.9)), [ai, af] = place(now);
    const dots = (list: Dot[], pull: number, color: string, alpha: number, title: string, text: string, of?: MapPull): void => {
      ctx.globalAlpha = alpha;
      for (const d of list) {
        const p = put(d.at[0], d.at[1], d.at[2] + 1), r = (d.boss ? 6.5 : 3.4) * scale;
        if (!seen(p)) continue;
        ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, 7); ctx.fillStyle = color; ctx.fill();
        ctx.lineWidth = d.boss ? 2.2 : 1; ctx.strokeStyle = d.boss ? '#f2cd7a' : '#0b0e10'; ctx.stroke();
        hits.push({ x: p[0], y: p[1], r: r + 4, pull, title: title || d.name, text, of });
      }
      ctx.globalAlpha = 1;
    };
    const done = (i: number): boolean => !full && now >= starts[i]! + pulls[i]!.secs;
    for (const [k, l] of run.left.entries()) if (!flat || leftPart[k] === part) dots(l.dots, -1, full ? '#f2c14e' : '#7d868e', full ? 1 : 0.6, full ? '' : 'Skipped', full ? '' : l.text);
    // The way from pull to pull, then each pull's area in its colour, around all of its mobs, and the mobs.
    const reach = 5 + 4.5 * scale, spots = pulls.map((p) => (p.dots.length ? p.dots.map((d) => d.at) : [way[p.at]!]).map((q) => put(q[0], q[1], q[2] + 1)));
    const lit = (i: number): boolean => i === pointed || (!full && now > 0 && now >= starts[i]! && !done(i));
    areas = pulls.map((_, i) => (full || !here(pulls[i]!.at) || !spots[i]!.every((q) => q[2] > cam.far * 0.06) ? null : areaOf(spots[i]!.map((q): [number, number] => [q[0], q[1]]), reach)));
    if (!full) {
      const points = track.map(([p]) => put(p[0], p[1], p[2] + 1)), pen = lines.getContext('2d')!;
      pen.setTransform(1, 0, 0, 1, 0, 0); pen.globalCompositeOperation = 'source-over'; pen.clearRect(0, 0, lines.width, lines.height);
      pen.setTransform(dpr, 0, 0, dpr, 0, 0); pen.lineJoin = pen.lineCap = 'round';
      const line = (to: number, color: string, width: number): void => {
        pen.beginPath();
        let up = true;
        for (let i = 0; i <= to; i++) { const p = points[i]!; if (p[2] < cam.far * 0.06 || (flat && track[i]![2] !== part)) up = true; else if (up) { up = false; pen.moveTo(p[0], p[1]); } else pen.lineTo(p[0], p[1]); }
        pen.strokeStyle = color; pen.lineWidth = width; pen.stroke();
      };
      line(points.length - 1, '#000a', 6); line(points.length - 1, '#f2c14e', 2.8);
      if (ai > 0) line(ai, '#0d1013a0', 3.2);
      pen.globalCompositeOperation = 'destination-out'; pen.fillStyle = '#000';
      for (const a of areas) if (a) pen.fill(a); // it runs between the pulls, not beneath them
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(lines, 0, 0); ctx.restore();
    }
    const shown = pulls.map((_, i) => i).filter((i) => here(pulls[i]!.at)).sort((a, b) => Number(lit(a)) - Number(lit(b)));
    for (const i of shown) {
      const area = areas[i], on = lit(i);
      if (!area) continue;
      ctx.globalAlpha = done(i) ? 0.3 : 1;
      ctx.lineWidth = on ? 7 : 5; ctx.strokeStyle = '#0b0e10b0'; ctx.stroke(area);
      ctx.fillStyle = pullColor(i, 58, on ? 0.6 : 0.38); ctx.fill(area);
      ctx.lineWidth = on ? 4 : 2.6; ctx.strokeStyle = on ? pullColor(i, 78) : pullColor(i); ctx.stroke(area);
      ctx.globalAlpha = 1;
    }
    for (const i of shown) { const p = pulls[i]!; dots(p.dots, i, full ? '#f2c14e' : pullColor(i, 74), done(i) ? 0.35 : 1, full ? '' : `Pull ${i + 1}${p.boss ? `: ${p.boss}` : ''}`, full ? '' : p.text, full ? undefined : p); }
    // Quest stops: a yellow exclamation mark.
    for (const s of run.stops) {
      if (!here(s.at)) continue;
      const p = put(s.where[0], s.where[1], s.where[2] + 1);
      if (!seen(p)) continue;
      ctx.beginPath(); ctx.arc(p[0], p[1], 8.5, 0, 7); ctx.fillStyle = '#0e1113f0'; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#ffd100'; ctx.stroke();
      ctx.font = '800 13px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#ffd100'; ctx.fillText('!', p[0], p[1] + 0.5);
      hits.push({ x: p[0], y: p[1], r: 11, pull: -1, title: s.name, text: s.quests });
    }
    // Numbers: a tag in the pull's colour on the edge of its area, where it covers the fewest mobs and tags; a boss's is
    // on the boss, with its name.
    const taken: [number, number][] = [], bosses: [string, number, number, boolean][] = [], mobsAt = shown.flatMap((i) => spots[i]!), tag = Math.max(6.5, Math.min(10, 4 + 4 * scale));
    const order = [...shown].sort((a, b) => Number(b === pointed) - Number(a === pointed) || Number(!!pulls[b]!.boss) - Number(!!pulls[a]!.boss) || a - b);
    for (const i of order) {
      const p = pulls[i]!, r = full ? 6.5 : p.boss ? tag + 2.5 : tag;
      if (full && !p.boss) continue;
      const bossAt = p.dots.filter((d) => d.boss).map((d) => put(d.at[0], d.at[1], d.at[2] + 1)), at = p.boss && bossAt.length ? bossAt : spots[i]!;
      if (!at.every(seen)) continue;
      const cx = mean(at.map((q) => q[0])), cy = mean(at.map((q) => q[1]));
      let x = cx, y = cy;
      if (p.boss) while (taken.some((t) => Math.hypot(t[0] - x, t[1] - y) < tag * 2 + 4)) y -= 6;
      else {
        const xs = at.map((q) => q[0]), ys = at.map((q) => q[1]), out = reach + tag * 0.6, [x0, x1, y0, y1] = [Math.min(...xs) - out, Math.max(...xs) + out, Math.min(...ys) - out, Math.max(...ys) + out];
        const room = ([tx, ty]: [number, number]): number => taken.reduce((n, t) => n + (Math.hypot(t[0] - tx, t[1] - ty) < tag * 2 + 1 ? 100 : 0), 0) + mobsAt.reduce((n, q) => n + (Math.hypot(q[0] - tx, q[1] - ty) < 11 ? 1 : 0), 0);
        const best = ([[cx, y0], [x1, cy], [x0, cy], [cx, y1]] as [number, number][]).map((q) => [room(q), q] as const).reduce((a, b) => (b[0] < a[0] ? b : a));
        if (best[0] >= 100 && i !== pointed) continue; // no room at this zoom
        [x, y] = best[1];
      }
      taken.push([x, y]);
      ctx.globalAlpha = done(i) ? 0.5 : 1; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = full ? '#d9a441' : pullColor(i, 66); ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = p.boss ? '#f2cd7a' : '#0b0e10'; ctx.stroke();
      if (!full) { ctx.fillStyle = '#0b0e10'; ctx.font = `800 ${Math.round(r * 1.2)}px system-ui,sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(i + 1), x, y + 0.5); }
      ctx.globalAlpha = 1;
      if (p.boss) bosses.push([p.boss, x, y, i === pointed]);
      hits.push({ x, y, r: r + 2, pull: i, title: full ? p.boss : `Pull ${i + 1}${p.boss ? `: ${p.boss}` : ''}`, text: full ? '' : p.text, of: full ? undefined : p });
    }
    // Each name goes beside its number where it's clear of the other names, and covers the fewest numbers.
    const named: [number, number, number, number][] = [];
    ctx.font = '600 13px system-ui,sans-serif';
    for (const [text, x, y, must] of bosses) {
      const w = ctx.measureText(text).width, spots: [CanvasTextAlign, number, number, number][] = [['left', x + 17, y, x + 16], ['right', x - 17, y, x - 18 - w], ['center', x, y - 23, x - w / 2 - 1], ['center', x, y + 23, x - w / 2 - 1]];
      let best: { align: CanvasTextAlign; x: number; y: number; box: [number, number, number, number] } | null = null, least = Infinity;
      for (const [align, tx, ty, from] of spots) {
        const b: [number, number, number, number] = [from, ty - 9, from + w + 2, ty + 9];
        if (b[0] < 2 || b[2] > W - 2 || named.some((o) => o[0] < b[2] && o[2] > b[0] && o[1] < b[3] && o[3] > b[1])) continue;
        const over = (tx: number, ty: number): boolean => tx + 9 > b[0] && tx - 9 < b[2] && ty + 9 > b[1] && ty - 9 < b[3];
        const covers = taken.filter((t) => over(t[0], t[1])).length + 4 * bosses.filter((o) => over(o[1], o[2])).length;
        if (covers < least) { least = covers; best = { align, x: tx, y: ty, box: b }; }
      }
      if (best) { named.push(best.box); label(text, best.x, best.y, '#f2cd7a', best.align); } else if (must) label(text, x + 17, y, '#f2cd7a');
    }
    if (full) return;
    // Where the way goes on to another part, and comes from one.
    if (flat) for (const [to, at] of [[part - 1, track.findIndex((t) => t[2] === part)], [part + 1, track.findLastIndex((t) => t[2] === part)]] as const) if (run.parts[to] && at >= 0) {
      const p = put(...track[at]![0]), text = `${to > part ? 'To' : 'From'} part ${to + 1}`;
      ctx.font = '600 12px system-ui,sans-serif';
      const w = ctx.measureText(text).width + 16;
      ctx.beginPath(); ctx.roundRect(p[0] - w / 2, p[1] - 11, w, 22, 11); ctx.fillStyle = '#0e1113f0'; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#f2c14e'; ctx.stroke();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#f2cd7a'; ctx.fillText(text, p[0], p[1] + 0.5);
      hits.push({ x: p[0], y: p[1], r: 14, pull: -1, part: to, title: text, text: '' });
    }
    // The group: an arrow along the way.
    if (flat && track[ai]![2] !== part) return;
    const a = track[ai]![0], b = track[Math.min(ai + 1, track.length - 1)]![0], [x, y] = put(a[0] + (b[0] - a[0]) * af, a[1] + (b[1] - a[1]) * af, a[2] + (b[2] - a[2]) * af + 1.5);
    let hx = 0, hy = 0;
    for (let i = ai + 1; i < track.length && Math.hypot(hx, hy) < 9; i++) { const q = put(...track[i]![0]); hx = q[0] - x; hy = q[1] - y; }
    ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(hy, hx)); ctx.beginPath(); ctx.moveTo(13, 0); ctx.lineTo(-9, -9); ctx.lineTo(-5, 0); ctx.lineTo(-9, 9); ctx.closePath();
    ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#111'; ctx.stroke(); ctx.restore();
    if (now <= 0) { const right = x + 90 > W; label('Entrance', right ? x - 16 : x + 16, y, '#fff', right ? 'right' : 'left'); }
  };

  const showPart = (to: number, look = true): void => {
    if (to === part || !run.parts[to]) return;
    part = to; dirty = true;
    for (const b of box.querySelectorAll<HTMLElement>('[data-part]')) b.setAttribute('aria-pressed', String(Number(b.dataset.part) === to));
    if (look && flat) fit();
  };
  /** Where the group is now. */
  const group = (): Point => { const [i, f] = place(now), a = track[i]![0], b = track[Math.min(i + 1, track.length - 1)]![0]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, flat ? 0 : a[2] + (b[2] - a[2]) * f]; };
  /** The camera over the group, `secs` after it last was. */
  const accompany = (secs: number): void => {
    const left = Math.exp(-secs / GLIDE), at = group();
    off = [off[0] * left, off[1] * left, off[2] * left];
    [cam.x, cam.y, cam.z] = [at[0] + off[0], at[1] + off[1], at[2] + off[2]];
    if (nearing) cam.far += (CLOSE - cam.far) * (1 - left);
  };

  /* ---- time ---- */
  const tick = (): void => {
    const isDone = (i: number): boolean => now >= starts[i]! + pulls[i]!.secs && now > 0;
    nowText.innerHTML = `${clock(now)} · <b>${run.money(pulls.reduce((s, p, i) => s + (isDone(i) ? p.gold : 0), 0))}</b>`;
    on.time(isDone, now, playing);
    if (now > 0) showPart(track[place(now)[0]]![2], !follow); // the map goes along with the group
    if (follow) accompany(0);
    dirty = true;
  };
  const play = (yes: boolean): void => {
    playing = yes;
    if (yes) {
      const at = group();
      follow = true; nearing = cam.far > CLOSE; off = [cam.x - at[0], cam.y - at[1], cam.z - at[2]];
    }
    playButton.setAttribute('aria-label', yes ? 'Pause' : 'Play the run');
    playButton.querySelector('path')!.setAttribute('d', yes ? PAUSE : PLAY);
  };
  let last = 0;
  const loop = (time: number): void => {
    if (!box.isConnected) return; // the panel shows something else now
    if (playing) {
      const secs = (time - last) / 1000, fighting = pulls.some((p, i) => now >= starts[i]! && now < starts[i]! + p.secs);
      now = Math.min(end, now + secs * run.pace * (fighting ? FIGHTING : WALKING));
      if (now >= end) play(false);
      slider.value = String((now / end) * 1000);
      if (follow) accompany(secs);
      tick();
    }
    last = time;
    if (dirty && W > 1) draw();
    requestAnimationFrame(loop);
  };
  playButton.addEventListener('click', () => { if (!playing && now >= end) now = 0; last = performance.now(); play(!playing); });
  el<HTMLElement>('[data-reset]').addEventListener('click', () => { play(false); now = 0; slider.value = '0'; follow = false; showPart(0, false); fit(); tick(); });
  slider.addEventListener('input', () => { now = (Number(slider.value) / 1000) * end; tick(); });

  /* ---- pointer, wheel and keys ---- */
  const down = new Map<number, { x: number; y: number; button: number }>();
  let moved = 0, pinch = 0, hot: Hit | null = null;
  const point = (pull: number): void => { if (pull === pointed) return; pointed = pull; dirty = true; on.point(pull); };
  /** What's under the pointer: a mob, a tag, or anywhere in a pull's area. */
  const hitAt = (x: number, y: number): Hit | null => {
    const on = hits.findLast((h) => Math.hypot(h.x - x, h.y - y) <= h.r);
    if (on) return on;
    const i = areas.findIndex((a) => a && ctx.isPointInPath(a, x * dpr, y * dpr)), p = pulls[i];
    return p ? { x, y, r: 0, pull: i, title: `Pull ${i + 1}${p.boss ? `: ${p.boss}` : ''}`, text: p.text, of: p } : null;
  };
  over.addEventListener('contextmenu', (e) => e.preventDefault());
  over.addEventListener('pointerdown', (e) => { over.setPointerCapture(e.pointerId); down.set(e.pointerId, { x: e.clientX, y: e.clientY, button: e.button }); moved = 0; pinch = 0; view.classList.add('dragging'); });
  over.addEventListener('pointermove', (e) => {
    const p = down.get(e.pointerId);
    if (p) {
      const dx = e.clientX - p.x, dy = e.clientY - p.y, other = [...down].find(([id]) => id !== e.pointerId)?.[1];
      moved += Math.abs(dx) + Math.abs(dy);
      if (other) { const d = Math.hypot(e.clientX - other.x, e.clientY - other.y); if (pinch) zoom(pinch / d); pinch = d; if (!follow) pan(dx / 2, dy / 2); }
      else if (flat || p.button === 2 || e.shiftKey) { if (moved >= 6) follow = false; if (!follow) pan(dx, dy); } // dragged away from the group
      else { cam.yaw -= dx * 0.006; cam.pitch = Math.max(0.2, Math.min(ABOVE, cam.pitch + dy * 0.005)); dirty = true; }
      p.x = e.clientX; p.y = e.clientY; tip.hidden = true;
      return;
    }
    const r = over.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    hot = hitAt(x, y);
    view.classList.toggle('hit', !!hot); tip.hidden = !hot;
    if (hot) {
      const title = document.createElement('b'), text = document.createElement('span');
      title.textContent = hot.title; text.textContent = hot.text; tip.replaceChildren(title, text);
      if (hot.of) tip.insertAdjacentHTML('beforeend', `<small>${run.money(hot.of.gold)} · ${clock(hot.of.secs)}</small>`);
      tip.style.left = `${Math.max(4, Math.min(x + 16, W - tip.offsetWidth - 6))}px`; tip.style.top = `${Math.max(4, Math.min(y + 16, H - tip.offsetHeight - 6))}px`;
    }
    if (e.pointerType === 'mouse') point(full ? -1 : hot?.pull ?? -1);
  });
  const up = (e: PointerEvent): void => {
    down.delete(e.pointerId); pinch = 0;
    if (!down.size) view.classList.remove('dragging');
    if (e.type !== 'pointerup' || moved >= 6) return;
    const r = over.getBoundingClientRect(), hit = hitAt(e.clientX - r.left, e.clientY - r.top);
    if (hit?.part !== undefined) showPart(hit.part);
    else if (hit && hit.pull >= 0 && !full) on.pick(hit.pull);
  };
  over.addEventListener('pointerup', up);
  over.addEventListener('pointercancel', up);
  over.addEventListener('pointerleave', () => { tip.hidden = true; if (!down.size) point(-1); });
  over.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.0012)); }, { passive: false });
  over.addEventListener('keydown', (e) => {
    const turn = (yaw: number, pitch: number): void => { cam.yaw += yaw; cam.pitch = Math.max(0.2, Math.min(ABOVE, cam.pitch + pitch)); };
    const keys: Record<string, () => void> = {
      ArrowLeft: () => (flat ? pan(50, 0) : turn(0.1, 0)), ArrowRight: () => (flat ? pan(-50, 0) : turn(-0.1, 0)), ArrowUp: () => (flat ? pan(0, 50) : turn(0, 0.08)), ArrowDown: () => (flat ? pan(0, -50) : turn(0, -0.08)),
      '+': () => zoom(0.88), '=': () => zoom(0.88), '-': () => zoom(1.14),
    };
    const key = keys[e.key];
    if (key) { e.preventDefault(); if (flat && e.key.startsWith('Arrow')) follow = false; key(); dirty = true; }
  });
  box.addEventListener('click', (e) => {
    const button = (e.target as Element).closest<HTMLElement>('[data-step], [data-view], [data-part]');
    if (button?.dataset.step) zoom(Number(button.dataset.step));
    if (button?.dataset.part) showPart(Number(button.dataset.part));
    if (button?.dataset.view) {
      const tilt = button.dataset.view === '3d', show = (): void => {
        flat = !tilt; cam.pitch = tilt ? TILTED : ABOVE; cam.yaw = tilt ? 0.35 : 0;
        for (const b of box.querySelectorAll<HTMLElement>('[data-view]')) b.setAttribute('aria-pressed', String(b === button));
        const switches = box.querySelector<HTMLElement>('.dm-parts');
        if (switches) switches.hidden = tilt;
        if (follow && playing) accompany(9); else fit();
      };
      if (!tilt || draw3d) show();
      else {
        button.textContent = '…';
        build3d().then(show, () => { button.title = 'The 3D view needs WebGL'; }).finally(() => { button.textContent = '3D'; });
      }
    }
  });
  let sized = false;
  new ResizeObserver(() => {
    const r = view.getBoundingClientRect();
    if (r.width < 2) return;
    W = r.width; H = r.height; dpr = Math.min(2, window.devicePixelRatio || 1);
    for (const c of [glCanvas, over, lines]) { c.width = W * dpr; c.height = H * dpr; }
    if (!sized) { sized = true; fit(); }
    dirty = true;
  }).observe(view);
  tick();
  requestAnimationFrame(loop);
  return {
    full: (yes) => { full = yes; if (yes) play(false); dirty = true; },
    point: (pull) => { pointed = pull; dirty = true; },
    go: (pull) => {
      const p = pulls[pull]!;
      follow = false;
      showPart(partAt(p.at), false);
      const at = p.dots.length ? p.dots.map((d) => d.at) : [way[p.at]!];
      cam.x = mean(at.map((q) => q[0])); cam.y = mean(at.map((q) => q[1])); cam.z = flat ? 0 : at[0]![2]; cam.far = Math.min(cam.far, 150);
      pointed = pull; dirty = true;
    },
  };
}
