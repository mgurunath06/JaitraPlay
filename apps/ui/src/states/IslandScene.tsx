import { useEffect, useRef } from "react";
import * as T from "three";
import { places } from "./island";

export function IslandScene({ paused, reduced, decorated }: { paused: boolean; reduced: boolean; decorated: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const controls = useRef<(pause: boolean, still: boolean, flags: boolean) => void>(() => {});
  useEffect(() => {
    const el = canvas.current!;
    if (!window.WebGL2RenderingContext) return;
    const context = el.getContext("webgl2", { antialias: true });
    if (!context) return;
    const renderer = new T.WebGLRenderer({ canvas: el, context, antialias: true });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    const scene = new T.Scene();
    scene.background = new T.Color(0x58ccdc);
    const camera = new T.OrthographicCamera(-10, 10, 6, -6, .1, 80);
    camera.position.set(0, 24, 18);
    camera.lookAt(0, 0, 0);
    const sun = new T.DirectionalLight(0xffebc0, 2.3);
    sun.position.set(-7, 16, 6);
    sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12 });
    sun.shadow.normalBias = .035;
    sun.shadow.mapSize.setScalar(1024);
    scene.add(sun, new T.HemisphereLight(0xfffaff, 0xb1dedf, 2));
    const box = new T.BoxGeometry(), ball = new T.DodecahedronGeometry(.5);
    const drum = new T.CylinderGeometry(.5, .5, 1, 32), cone = new T.ConeGeometry(.5, 1, 8);
    const paints = new Map<number, T.MeshStandardMaterial>();
    function shape(parent: T.Object3D, geometry: T.BufferGeometry, color: number,
      x: number, y: number, z: number, w: number, h: number, d = w) {
      if (!paints.has(color)) paints.set(color, new T.MeshStandardMaterial({ color, flatShading: true }));
      const part = new T.Mesh(geometry, paints.get(color));
      part.scale.set(w, h, d);
      part.position.set(x, y, z);
      // Local transforms are fixed even on the moving train, clouds and birds.
      part.matrixAutoUpdate = false;
      part.castShadow = part.receiveShadow = true;
      parent.add(part);
      return part;
    }
    const cream = 0xfff2ce, red = 0xf25c48, ink = 0x324260, gold = 0xffb328;
    const water = shape(scene, box, 0x37bbd3, 0, -.65, 0, 32, .1, 24);
    water.castShadow = false;
    // Draw broad opaque surfaces last so depth testing skips covered pixels.
    water.renderOrder = 3;
    const sand = shape(scene, drum, 0xffd28a, 0, -.4, 0, 18.5, .55, 13.8);
    const grass = shape(scene, drum, 0x89cb61, 0, -.2, 0, 17.6, .4, 13);
    sand.renderOrder = 2;
    grass.renderOrder = 1;
    const ripple = new T.RingGeometry(.491, .5, 64);
    const waves: T.Mesh[] = [];
    for (const size of [19.1, 20.2, 16.8, 16.4]) {
      const rail = size < 18;
      const ring = shape(scene, ripple, rail ? ink : 0x9ce9ef, 0, rail ? .025 : -.58, 0, size, size * .74);
      ring.rotation.x = -Math.PI / 2;
      ring.castShadow = false;
      if (!rail) {
        ring.matrixAutoUpdate = true;
        waves.push(ring);
      }
    }
    const flags = new T.Group();
    scene.add(flags);
    places.forEach(({ x, y, id }, i) => {
      const land = new T.Group();
      land.position.set((x - 50) / 5, 0, (y - 50) * .15);
      scene.add(land);
      shape(land, drum, 0xb8de72, 0, .03, 0, 3, .08, 2.5);
      const color = [0x228a68, 0xf57a48, 0x8766cc, red, 0x3289cc, 0xed6494, ink][i];
      if (id === "letters") {
        for (const n of [-1, 0, 1]) {
          shape(land, drum, 0x91502b, n * .8, .45, 0, .26, .9);
          shape(land, cone, n ? color : 0x36b777, n * .8, 1.12, 0, 1.35, n ? 1.6 : 2.5);
        }
      } else if (id === "numbers") {
        for (const n of [-1, 0, 1]) {
          shape(land, box, 0x39885a, n * .8, .5, 0, .1, 1);
          for (let j = 0; j < 6; j++) shape(land, ball, n ? gold : red,
            n * .8 + .32 * Math.cos(j * Math.PI / 3), 1 + .32 * Math.sin(j * Math.PI / 3), 0, .46, .46);
          shape(land, ball, cream, n * .8, 1, .16, .46, .46);
        }
      } else if (id === "move") {
        shape(land, drum, color, 0, .25, 0, 2.6, .45, 2);
        shape(land, drum, cream, 0, .49, 0, 2.15, .08, 1.65);
        shape(land, ball, red, 0, .93, 0, .88, .88);
      } else {
        const tower = id === "guessing", h = tower ? 2 : 1;
        shape(land, tower ? drum : box, cream, 0, h / 2, 0, 1.8, h, 1.35);
        shape(land, cone, color, 0, h + .45, 0, 2.45, 1, 2.1);
        shape(land, box, ink, 0, .4, .69, .48, .8, .1);
        for (const n of [-1, 1]) shape(land, box, gold, n * .56, .6, .67, .32, .38, .1);
        if (id === "rail") shape(land, drum, red, .6, 1.5, 0, .32, .94);
      }
      const pole = land.position.clone();
      shape(flags, box, ink, pole.x + 1.2, .7, pole.z, .06, 1.4);
      shape(flags, box, gold, pole.x + 1.45, 1.3, pole.z, .5, .33, .08);
    });
    const train = [red, gold, 0x477ae0].map((color, i) => {
      const car = new T.Group();
      scene.add(car);
      shape(car, box, color, 0, .36, 0, .84, .45, .53);
      shape(car, box, cream, -.15, .66, 0, .44, .24, .44);
      shape(car, box, ink, -.15, .81, 0, .55, .08, .57);
      if (!i) shape(car, drum, ink, .28, .74, 0, .18, .43);
      for (const n of [-1, 1]) shape(car, ball, ink, .26 * n, .16, .19, .32, .32);
      return car;
    });
    const clouds = [-1, 1].map(side => {
      const cloud = new T.Group();
      scene.add(cloud);
      cloud.position.set(side * 8, 2, -4.6);
      for (const n of [-1, 0, 1]) shape(cloud, ball, 0xffffff, n * .75, 0, 0, 1.7, n ? .8 : 1.5);
      return cloud;
    });
    const birds = [-1, 1].map(side => {
      const bird = new T.Group();
      scene.add(bird);
      for (const n of [-1, 1]) shape(bird, box, ink, .17 * n, 0, 0, .4, .07, .11).rotation.z = n * .42;
      bird.position.set(side * 7, 2, 6);
      return bird;
    });
    scene.traverse(part => part.updateMatrix());
    scene.matrixAutoUpdate = false;
    let frame = 0, idle = true, still = false, low = false, start = 0, count = 0;
    const size = new T.Vector2();
    function resize() {
      const ratio = low ? .7 : Math.min(1, devicePixelRatio);
      const width = el.clientWidth, height = el.clientHeight;
      renderer.getSize(size);
      if (size.x !== width || size.y !== height || renderer.getPixelRatio() !== ratio) {
        renderer.setDrawingBufferSize(width, height, ratio);
      }
    }
    function draw(now: number) {
      const t = still ? 0 : now / 1000;
      train.forEach((car, i) => {
        const a = t * .22 - i * .16;
        car.position.set(8.3 * Math.sin(a), 0, 6.14 * Math.cos(a));
        car.rotation.y = Math.atan2(.74 * Math.sin(a), Math.cos(a));
      });
      waves.forEach((wave, i) => {
        const width = 19.2 + i * 1.15 + .42 * Math.sin(t * 1.4 + i);
        wave.scale.set(width, width * .74, 1);
      });
      clouds.forEach((cloud, i) => cloud.position.x = (i ? 8 : -8) + .7 * Math.sin(t * .24 + i));
      birds.forEach((bird, i) => {
        bird.position.x = (i ? 7 : -7) + Math.sin(t * .6);
        bird.position.y = 2 + .24 * Math.cos(t * 2 + i);
      });
      renderer.render(scene, camera);
      if (still || idle) return;
      if (!start) start = now;
      count++;
      if (now - start >= 2000) {
        const fps = count * 1000 / (now - start);
        el.dataset.fps = fps.toFixed(1);
        if (fps < 57 && !low) {
          low = true;
          sun.shadow.mapSize.setScalar(512);
          sun.shadow.map?.dispose();
          sun.shadow.map = null;
          resize();
        }
        count = 0;
        start = now;
      }
      frame = requestAnimationFrame(draw);
    }
    controls.current = (pause, freeze, show) => {
      cancelAnimationFrame(frame);
      idle = pause;
      still = freeze;
      flags.visible = show;
      start = count = 0;
      if (!idle) { resize(); draw(performance.now()); }
    };
    const observer = new ResizeObserver(() => {
      if (!idle) { resize(); if (still) draw(0); }
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      for (const geometry of [box, ball, drum, cone, ripple]) geometry.dispose();
      paints.forEach(material => material.dispose());
      sun.shadow.dispose();
      renderer.dispose();
    };
  }, []);
  useEffect(() => controls.current(paused, reduced, decorated), [paused, reduced, decorated]);
  return <canvas ref={canvas} aria-hidden="true" />;
}
