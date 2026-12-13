import { finish } from "./finish";
import { traffic, pickupLane, type Cruise } from "./cruise";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { offset as railOffset } from "../rail/journey";
import { railway, type Railway } from "../rail/scenery";
import * as T from "three";

export const paints = ["#f34251", "#ffb51b", "#ad65ef", "#00a4ee"];
export const tracks = ["Town Loop", "Hill Run", "Seaside Sprint"];
export function world(canvas: HTMLCanvasElement, track: number, still: boolean, mode?: "night" | "wash") {
  const renderer = new T.WebGLRenderer({ canvas, antialias: false });
  const scene = new T.Scene(),
    eye = new T.PerspectiveCamera(58, 1, 0.1, 250);
  const post = finish(renderer, scene, eye);
  const sky = track === 2 ? 0xffbc97 : 0x83dafa;
  scene.background = new T.Color(sky);
  scene.fog = new T.Fog(sky, 52, 145);
  const sun = new T.DirectionalLight(0xffefd5, 2);
  sun.position.set(-6, 10, 4);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -20, right: 20, bottom: -20, top: 20, far: 80 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = 0.04;
  sun.shadow.mapSize.setScalar(1024);
  const glow = new T.PointLight(0xff3528, 0, 5);
  scene.add(glow);
  const midnight = mode === "night";
  scene.add(
    sun,
    midnight
      ? new T.HemisphereLight(0xbfd2ff, 0xc6aaff, 0.86)
      : new T.HemisphereLight(0xffffff, 0xffccbb, 1.65),
  );
  const beams = midnight
    ? [-1, 1].map((side) => {
        const lamp = new T.SpotLight(0xffeeb4, 440, 23, 0.24, 0.85, 1.5);
        scene.add(lamp, lamp.target);
        return { lamp, side };
      })
    : [];
  const cube = new T.BoxGeometry(),
    ball = new T.IcosahedronGeometry(1, 1),
    roof = new T.ConeGeometry(1, 1, 6);
  const solid = new T.MeshStandardMaterial({ flatShading: true });
  const gloss = new T.MeshStandardMaterial({ metalness: 0.42, roughness: 0.2, envMapIntensity: 1.7 });
  const luminous = new T.MeshBasicMaterial({ color: new T.Color(3, 3, 3) });
  const batches = [
    cube,
    ball,
    roof,
    new RoundedBoxGeometry(1, 1, 1, 2, 0.17),
    new T.IcosahedronGeometry(1, 0),
  ].map((g, index) => {
    const mesh = new T.InstancedMesh(g, index === 4 ? luminous : index === 3 ? gloss : solid, 1600);
    mesh.castShadow = mesh.receiveShadow = !mode;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  });
  const dummy = new T.Object3D(),
    ink = new T.Color();
  function draw(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
    shape = 0,
    roll = 0,
    yaw = 0,
    pitch = 0,
  ) {
    const mesh = batches[shape],
      i = mesh.count++;
    dummy.position.set(x, y, z);
    dummy.scale.set(w, h, d);
    dummy.rotation.set(pitch, yaw, roll);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, ink.set(color));
  }
  const signs = new Map<string, T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial>>();
  function sign(
    label: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    bg = "#fff5bc",
    key = label,
  ) {
    let mesh = signs.get(key);
    if (!mesh) {
      const c = document.createElement("canvas");
      c.width = 512;
      c.height = 256;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 512, 256);
      ctx.fillStyle = "#132d51";
      ctx.font = "900 " + (label.length > 3 ? 120 : 208) + "px system-ui";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, 256, 120, 480);
      const map = new T.CanvasTexture(c);
      map.colorSpace = T.SRGBColorSpace;
      mesh = new T.Mesh(new T.PlaneGeometry(), new T.MeshBasicMaterial({ map, transparent: true }));
      signs.set(key, mesh);
      scene.add(mesh);
    }
    mesh.visible = true;
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, 1);
  }
  let quality = 1,
    frames = 0,
    start = performance.now(),
    fps = 0;
  const curve = (s: number) => {
    const bend = track === 1 ? T.MathUtils.smoothstep(Math.abs(s - 2370), 200, 390) : 1;
    return bend * (Math.sin(s / 42) * 9 + Math.sin(s / 85) * 12);
  };
  const hill = (s: number) => Math.sin(s / 38) * (track === 1 ? 4 : 1);
  function render(
    t: number,
    s: number,
    x: number,
    speed: number,
    turbo: boolean,
    beep: boolean,
    paint: number,
    van: boolean,
    gate: number,
    letters: string[],
    red: boolean,
    shine: boolean,
    rail?: Railway,
    drive?: Cruise,
  ) {
    frames++;
    if (t - start > 1500) {
      fps = (frames * 1000) / (t - start);
      frames = 0;
      start = t;
      quality = T.MathUtils.clamp(quality + (fps < 55 ? -0.12 : fps > 59 ? 0.04 : 0), 0.48, 1);
    }
    const size = quality < 0.85 ? 512 : 1024;
    if (sun.shadow.mapSize.x !== size) {
      sun.shadow.mapSize.setScalar(size);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
    sun.castShadow = !mode && quality > 0.57;
    const width = canvas.clientWidth,
      height = canvas.clientHeight;
    if (canvas.width !== Math.floor(width * quality) || canvas.height !== Math.floor(height * quality))
      renderer.setSize(width * quality, height * quality, false);
    eye.aspect = width / height;
    eye.fov = still ? 58 : 55 + speed * 0.38;
    eye.updateProjectionMatrix();
    const X = (n: number) => curve(n) - curve(s),
      Y = (n: number) => hill(n) - hill(s);
    eye.position.set(x * 0.72 + (turbo && !still ? 0.045 * Math.sin(t * 0.07) : 0), 4.3, 9.1);
    eye.lookAt(X(s + 12) * 0.52 + x * 0.42, Y(s + 12) * 0.4 + 0.45, -8);
    if (rail) {
      eye.position.set(x + 3.4, 6, 11 + rail.cars * 1.5);
      eye.lookAt(x, 1.5, -3);
    }
    batches.forEach((m) => (m.count = 0));
    signs.forEach((m) => (m.visible = false));
    const tunnel = track === 1 && s % 800 >= 500 && s % 800 < 610;
    const night = mode === "night" ? 1 : mode === "wash" ? 0 : (1 - Math.cos((t * Math.PI) / 65000)) / 2;
    const tint = (scene.background as T.Color)
      .set(sky)
      .lerp(ink.set("#ff986a"), Math.sin(night * Math.PI))
      .lerp(ink.set("#20255a"), night ** 3);
    scene.fog!.color.copy(tint);
    sun.intensity = tunnel ? 0.5 : 2.1 - night * 1.8;
    scene.environmentIntensity = 0.46 - night * 0.32;
    const lights = tunnel || night > 0.7 || drive?.lights;
    const brake = !!drive && drive.target < drive.speed;
    const blink = Math.floor(t / 400) % 2 === 0;
    glow.position.set(x, 0.85, 2.5);
    glow.intensity = brake ? 8 : 0;
    if (!still) eye.position.y += Math.sin(t * 0.042) * 0.035 * (speed / 61) ** 2;
    for (let k = 0; k < 18; k++) {
      const u = (k - 9) * 9,
        h = 10 + 8 * Math.sin(k * 7);
      draw(u - X(s + 50), h / 2, -94, 7, h, 7, "#829bc5");
      if (night > 0.7) draw(u - X(s + 50), h * 0.76, -90, 5, 0.6, 0.4, "#ffe38c");
    }
    if (mode === "wash") {
      const approach = Math.min(1, s / 22);
      eye.position.set(0, 4.3 - approach * 1.6, 9 - approach * 3.7);
      eye.lookAt(0, 1, 0);
      for (const side of [-1, 1]) draw(side * 3, 2.5, s - 22, 1, 5, 2, "#22ccc3", 3);
      draw(0, 5, s - 22, 7, 1, 2, "#ffce42", 3);
      sign("🫧", 0, 4.8, s - 21, 2, 1.5, "transparent");
    }
    if (mode === "night") {
      for (const { lamp, side } of beams) {
        lamp.position.set(x + side, 0.95, -2);
        lamp.target.position.set(X(s + 12) + x + side * 1.8, Y(s + 12), -12);
      }
      for (let i = 0; i < 100; i++) {
        const r = 0.07 + (i % 4) * 0.035;
        draw(48 * Math.sin(i * i * 39), 8 + ((i * 13) % 21), -55, r, r, r, "#ffefbf", 4);
      }
      for (let i = 0; i < 24; i++) {
        const n = Math.floor(s / 2) * 2 + 2 * i;
        const wave = Math.sin(n + (still ? 0 : t / 670));
        draw(X(n) + (n % 4 ? 6 : -6) + wave, Y(n) + 2 + wave, s - n, 0.08, 0.08, 0.08, "#ceff49", 4);
      }
    }
    const drift = still ? 0 : Math.sin(t * 0.0004);
    if (!mode) sign("🪁", 12 + drift * 3, 12, -38, 6, 5, "transparent");
    sign("🕊️", -9 + drift * 8, 9, -32, 4, 3, "transparent");
    const bx = -18 + drift * 5;
    draw(bx, 16, -60, 5, 6, 5, "#f55d63", 1);
    draw(bx, 9, -60, 2, 1.5, 2, "#b56a36");
    for (const a of [-1, 1]) draw(bx + a, 11, -60, 0.09, 4, 0.09, "#fff1ad");
    if (!mode && night > 0.72 && !still)
      for (let j = 0; j < 48; j++) {
        const r = (t % 2800) / 2800;
        draw(
          16 + Math.sin(j) * 10 * r,
          17 + Math.cos(j) * 10 * r - 4 * r * r,
          -51,
          0.55 * (1 - r),
          0.75 * (1 - r),
          0.4,
          paints[j % 4],
          1,
        );
      }
    for (let i = Math.floor(s / 4) - 3; i < Math.floor(s / 4) + 37; i++) {
      const n = i * 4,
        z = s - n,
        c = X(n),
        y = Y(n),
        phase = n % 800;
      const yaw = -Math.atan((X(n + 2) - X(n - 2)) / 4),
        pitch = Math.atan((Y(n + 2) - Y(n - 2)) / 4);
      const road = (offset: number, w: number, h: number, color: string, lift = 0) =>
        draw(c + offset, y + lift, z, w, h, 4.8 / Math.cos(yaw), color, 0, 0, yaw, pitch);
      road(0, rail && railOffset(n) ? 22 : 11, 0.25, rail ? "#af967b" : "#566078");
      if (!rail && i % 3 === 0)
        for (const stripe of [-1.6, 1.6])
          draw(c + stripe, y + 0.16, z, 0.16, 0.04, 2, "white", 0, 0, yaw, pitch);
      const bridge = !(rail && railOffset(n)) && track === 1 && phase >= 160 && phase < 300;
      const inside = track === 1 && phase >= 500 && phase < 610;
      if (mode === "night" && !inside && i % 5 === 0) {
        const side = i % 10 ? 1 : -1;
        draw(c + side * 5.6, y + 3, z, 0.18, 6, 0.18, "#363d7d");
        draw(c + side * 5.6, y + 6, z, 0.58, 0.65, 0.58, "#ffdb76", 4);
        draw(c + side * 5.6, y + 3.6, z, 1.45, 1.45, 0.18, "#19ecff", 4);
        sign("➜", c + side * 5.6, y + 3.6, z + 0.22, 2.3, 2, "#6efffa", "arrow" + ((i / 5 + 9) % 9));
      }
      if (inside) road(0, 14, 1, "#474467", 7);
      for (const side of [-1, 1]) {
        if (!rail) road(side * 5, 0.35, 0.35, Math.floor(i / 2) % 2 ? "#fffbe5" : "#ff6861");
        if (inside || bridge) {
          road(side * 5.7, 0.6, inside ? 8 : 1.2, "#615386", inside ? 3 : 0.4);
          if (inside && i % 3 === 0) draw(c + side * 5.3, y + 4, z, 0.4, 0.5, 1, "#ffe16e");
        }
        const sea = side === 1 && track === 2;
        draw(
          c + side * 43,
          y - (bridge ? 9 : 2.1),
          z,
          77,
          3.8,
          6,
          sea || bridge ? "#22bcd6" : track === 2 ? "#ffde93" : "#88d574",
        );
        if (bridge) {
          draw(c + side * 4, y - 5, z, 1.2, 10, 2, "#837dad");
          if (i % 10 === 0) {
            draw(c + side * 13, y - 6.8, z, 5, 1.5, 2, "#fff5aa", 3);
            draw(c + side * 13, y - 4, z, 2, 5, 1, "#ff696b", 2);
          }
        } else if (!sea && !inside)
          for (let j = 0; j < 4; j++)
            draw(c + side * (6.5 + j * 0.67), y, z + Math.sin(i + j), 0.34, 0.7, 0.36, "#4eab68", 2);
        if (bridge || inside || (rail && Math.abs(n - rail.platform) < 10)) continue;
        const u = c + side * (10 + Math.abs(i % 3));
        if (sea) {
          if (i % 6 === 0) {
            draw(u, y, z, 4, 0.8, 1, "#fff2bc");
            draw(u, y + 2, z, 1.6, 4, 1, "#fc5865", 2);
          }
        } else if (track === 0 && i % 3 === 0) {
          const h = 4 + Math.abs(i % 5);
          draw(u, y + h / 2, z, 6, h, 6, i % 2 ? "#ffc876" : "#7fd7df");
          draw(u, y + h, z, 6.35, 0.36, 6.35, "#fff2cd");
          draw(u, y + h + 1, z, 4.45, 2.4, 4.45, "#eb645b", 2);
          draw(u - side * 3, y + 1.45, z, 0.16, 2.9, 1.55, "#285078");
          draw(u - side * 3.46, y + 3, z, 1, 0.22, 2, "#ff6265");
          for (const dz of [-1.95, 1.95]) {
            draw(u - side * 3, y + 2.3, z + dz, 0.14, 1.55, 1.1, night > 0.64 ? "#ffdf83" : "#3674a0");
            draw(u - side * 3, y + 1.45, z + dz, 0.32, 0.14, 1.28, "#fff2cd");
          }
          for (const dx of [-1, 1]) draw(u + dx, y + 3, z + 3, 1, 1.6, 0.2, "#336185");
        } else if (i % 3 === 1) {
          draw(u, y + 1, z, 0.65, 3, 0.65, "#9e6046");
          draw(u, y + 3, z, 2, 2.6, 2, i % 2 ? "#24a983" : "#56bf69", 1);
          draw(u + side * 24, y - 1, z, 16, 9 + (i % 6), 16, "#72bc83", 1);
        }
      }
      if (n % 400 === 80) {
        const wave = still || !(beep || t < (drive?.wave ?? 0)) ? 0 : Math.sin(t * 0.012);
        draw(c + 6, y + 1, z, 0.9, 1.6, 0.8, "#ff805c", 3);
        draw(c + 6, y + 2.3, z, 0.6, 0.65, 0.6, "#ffbe8c", 1);
        draw(c + 5.4, y + 1.9, z, 0.22, 1, 0.24, "#ffbe8c", 0, 0.6 + wave * 0.7);
        sign("🐮", c - 6, y + 2 + (beep ? 1 : 0), z, 3.6, 3.6, "transparent");
        draw(c - 4.7, y + 2.2, z, 0.35, 1.2, 0.35, "#fff5ec", 0, wave);
        for (let j = 0; j < 5; j++)
          draw(c + 6 + j * 0.7, y + 4 + (j % 3) + wave * 0.3, z, 0.62, 0.85, 0.62, paints[j % 4], 1);
      }
      if (n % 800 === 400) sign("🌈", c, y + 8, z, 18, 12, "transparent");
      if (!rail && n % 800 === 680) {
        for (const side of [-1, 1]) draw(c + side * 4.6, y + 2, z, 1, 5, 2, "#45d9eb");
        draw(c, y + 5, z, 11, 1, 2, "#ffe272");
        for (let j = 0; j < 24; j++)
          draw(
            c + Math.sin(j) * 4,
            y + ((j + (still ? 0 : t * 0.003)) % 5),
            z,
            0.18,
            0.18,
            0.18,
            "#c4fcff",
            1,
          );
      }
      if (!rail && n % 800 === 320) draw(c, y + 0.45, z, 9, 0.25, 6, "#ffac3e", 0, 0, 0, 0.22);
      if (!rail && n % 100 === 40)
        sign(n % 200 === 40 ? "🪙" : "⭐", c + pickupLane(n) * 3.15, y + 1.6, z, 2.5, 2.5, "transparent");
      if (!rail && phase === 468) {
        draw(c, y + 0.2, z, 3, 0.1, 5, "#27edd9");
        sign("⚡", c, y + 1, z, 2, 2, "transparent");
      }
      if (!rail && (n === 1112 || n === 2312)) {
        for (const a of [-1, 1]) draw(c + a * 4.7, y + 2, z, 1, 5, 2, "#007c94", 3);
        draw(c, y + 5, z, 11, 0.6, 2, "#ff6251", 3);
        sign(n === 1112 ? "🪙🪙🪙" : "⛽", c, y + 5, z + 1.1, 5, 2);
        if (n === 1112 && drive?.tollClosed) draw(c, y + 1, z, 9, 0.4, 0.3, "#ff6539");
      }
      if (track === 0 && n === 380) {
        draw(c + 4, y + 3, z, 0.4, 6, 0.4, "#24314a");
        draw(c + 4, y + 6, z, 2, 3, 1, "#24314a");
        draw(c + 4, y + 6 + (red ? 0.65 : -0.65), z + 0.5, 0.75, 0.75, 0.4, red ? "#ff2727" : "#46ff80", 1);
      }
    }
    if (drive && !rail)
      for (const vehicle of traffic) {
        const n = vehicle.start + 3 * drive.trafficTime,
          z = s - n;
        if (z > 9 || z < -136) continue;
        const lane = vehicle.lane * 3.15;
        // Friendly traffic yields onto the shoulder when the player stays in its lane.
        const yieldBy = (1 - T.MathUtils.smoothstep(Math.abs(z), 4, 22)) * (Math.abs(x - lane) < 2.6 ? 3 : 0);
        const u = X(n) + lane + (lane > 0 ? -1 : 1) * yieldBy;
        const bus = vehicle.kind === "bus",
          h = vehicle.kind === "car" ? 1.4 : 2.7;
        draw(u, Y(n) + 0.45 + h / 2, z, 2.25, h, 5, bus ? "#ffad19" : h > 2 ? "#58a7e6" : "#f16075", 3);
        draw(u, Y(n) + h, z, 2.3, 0.65, 5.05, "#264063", 3);
        for (const a of [-1, 1]) {
          for (const b of [-1, 1]) draw(u + a, Y(n) + 0.56, z + b * 1.5, 0.32, 0.5, 0.5, "#283047", 1);
          draw(u + a * 0.8, Y(n) + 0.9, z + 2.5, 0.38, 0.26, 0.16, "#ff3333");
        }
      }
    if (lights && !midnight) {
      for (const a of [-1, 1]) draw(x + a, 0.39, -4.4, 1, 0.05, 2.5, "#ffecae", 1);
    }
    if (turbo && !still)
      for (const a of [-1, 1])
        draw(x + a, 0.68, 2.5, 0.25, 0.24, 1.35 + 0.3 * Math.sin(t * 0.02), "#ff942e", 1);
    if (gate > s && gate - s < 125) {
      for (const side of [-1, 0, 1])
        draw(X(gate) + side * 5, Y(gate) + 2.5, s - gate, 0.35, 5, 0.5, "#ffba49");
      letters.forEach((l, i) => sign(l, X(gate) + i * 5 - 2.5, Y(gate) + 5, s - gate, 4.7, 2.6));
    }
    if (rail) {
      railway(rail, draw, sign, X, Y, s, t, still, paints[paint], van, beep, !!lights, shine);
    } else {
      const jump = still
        ? 0
        : Math.max(0, Math.sin(Math.min(1, Math.max(0, ((s % 800) - 317) / 28)) * Math.PI)) * 2.65 +
          (speed > 1 ? 0.045 * Math.sin(s * 1.5) : 0);
      const body = paints[paint];
      draw(x, 0.82 + jump, 0, 2.45, 1, 3.8, body, 3);
      draw(x, 1.56 + jump, 0, 2.15, van ? 1.45 : 1, van ? 3.4 : 2.25, body, 3);
      draw(x, 1.65 + jump, van ? 1.72 : 1.14, 1.9, van ? 0.95 : 0.65, 0.05, "#254568");
      for (const side of [-1, 1]) {
        for (const z of [-1.25, 1.25]) draw(x + side * 1.13, 0.6 + jump, z, 0.34, 0.49, 0.49, "#252843", 1);
        for (const z of [-1.25, 1.25]) {
          draw(x + side * 1.43, 0.6 + jump, z, 0.045, 0.28, 0.28, "#e1f2ff", 1);
          draw(x + side * 1.47, 0.6 + jump, z, 0.04, 0.5, 0.075, "#344360", 0, 0, 0, still ? 0 : s * 2);
        }
        draw(x + side * 1.18, 1.57 + jump, -0.62, 0.36, 0.22, 0.35, body, 3);
        draw(x + side * 0.92, 0.86 + jump, 1.94, 0.52, 0.36, 0.13, brake ? "#ff1414" : "#b82249", 3);
        if (blink && (drive?.hazard || (drive && drive.blink > t && drive.direction === side)))
          draw(x + side * 0.91, 0.92 + jump, 2.04, 0.46, 0.27, 0.1, "#ffeb81");
        if (lights && !midnight) draw(x + side, 0.19, -5, 1.2, 0.04, 3, "#ffeab3", 1);
      }
      draw(x, 0.48 + jump, 1.91, 2.18, 0.18, 0.23, "#2a3c57", 3);
      draw(x, 1.13 + jump, 1.92, 0.62, 0.07, 0.08, "#c6dbe9", 3);
      if (!van) {
        draw(x, 2.11 + jump, 1.04, 2.26, 0.12, 0.43, body, 3);
        draw(x, 2.05 + jump, 1.24, 0.68, 0.065, 0.06, "#ff6265");
      }
      sign("JAITRA", x, 0.78 + jump, 1.94, 1.22, 0.39);
      if (!still && speed > 0)
        for (let j = 0; j < 22; j++) {
          const k = (t * 0.0018 + j * 0.31) % 1;
          draw(
            x + (j % 2 ? 1 : -1) * (1 + k),
            jump + 0.45 + k * (shine ? 3 : 0.4),
            2 + 3 * k,
            0.09,
            0.09,
            0.09,
            shine ? "#ffed43" : "#ede1cb",
            1,
          );
        }
    }
    if (rail && blink && drive?.hazard)
      for (const a of [-1, 1]) draw(x + a, 1.4, 2.25, 0.22, 0.19, 0.14, "#ff9412", 1);
    if (drive?.party)
      for (let i = 0; i < 8; i++)
        draw(
          x - 1.05 + i * 0.3,
          rail ? 3.4 : van ? 2.33 : 2.1,
          0,
          0.25,
          0.15,
          0.25,
          paints[(i + Math.floor(t / 600)) % 4],
          1,
        );
    for (const mesh of batches) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    post.draw(mode ? 0 : quality, still ? 0 : (speed / 61) ** 2);
    return fps;
  }
  return {
    render,
    dispose() {
      signs.forEach((m) => {
        m.material.map?.dispose();
        m.geometry.dispose();
        m.material.dispose();
      });
      batches.forEach((m) => {
        m.dispose();
        m.geometry.dispose();
      });
      post.dispose();
      sun.shadow.dispose();
      for (const { lamp } of beams) lamp.dispose();
      luminous.dispose();
      gloss.dispose();
      solid.dispose();
      renderer.dispose();
    },
  };
}
