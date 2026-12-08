import * as T from "three";
import { createWorld, sectors, canvasTex } from "./world.js";
import { createWeapon, makeEnemyTemplate } from "./models.js";
const clamp = T.MathUtils.clamp,
  lerp = T.MathUtils.lerp,
  dir = new T.Vector3(),
  aimVec = new T.Vector3(),
  projected = new T.Vector3();
const waves = [
  [
    [-3, 15],
    [5, -2],
    [-3, -17],
    [5, -24],
  ],
  [
    [-4, -39],
    [4, -53],
    [-3, -63],
    [7, -75],
  ],
  [
    [-4, -43],
    [4, -81],
    [-5, -78],
  ],
  [
    [5, -93],
    [-3, -104],
    [2, -116],
  ],
  [
    [-6, -95],
    [4, -104],
  ],
  [
    [-7, -50],
    [4, -79],
  ],
];
function boxEntry(o, d, b, limit = Infinity) {
  let near = 0,
    far = limit;
  for (const [k, lo, hi] of [
    ["x", b.x - b.w, b.x + b.w],
    ["z", b.z - b.d, b.z + b.d],
    ["y", b.bottom, b.top],
  ]) {
    if (Math.abs(d[k]) < 0.00001) {
      if (o[k] < lo || o[k] > hi) return Infinity;
      continue;
    }
    let a = (lo - o[k]) / d[k],
      s = (hi - o[k]) / d[k];
    if (a > s) [a, s] = [s, a];
    near = Math.max(near, a);
    far = Math.min(far, s);
    if (far < near) return Infinity;
  }
  return near;
}
function envTexture() {
  const t = canvasTex(512, 256, (c) => {
    let g = c.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, "#d9e5eb");
    g.addColorStop(0.43, "#7a91a5");
    g.addColorStop(0.5, "#a0acac");
    g.addColorStop(0.56, "#363b3b");
    g.addColorStop(1, "#212724");
    c.fillStyle = g;
    c.fillRect(0, 0, 512, 256);
    c.fillStyle = "#ffe6b2";
    c.fillRect(43, 79, 20, 51);
    c.fillStyle = "#e3f3ff";
    c.fillRect(330, 66, 94, 16);
  });
  t.mapping = T.EquirectangularReflectionMapping;
  return t;
}
export class Game {
  constructor(canvas, settings, sound, ui) {
    this.canvas = canvas;
    this.settings = settings;
    this.snd = sound;
    this.ui = ui;
    this.keys = new Set();
    this.joy = { x: 0, y: 0 };
    this.pos = new T.Vector3();
    this.enemies = [];
    this.fx = [];
    this.state = "ready";
    this.checkpoint = 0;
    this.touch =
      matchMedia("(pointer:coarse)").matches || navigator.maxTouchPoints > 0;
    this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: !this.touch,
      powerPreference: "high-performance",
      alpha: false,
    });
    const gl = this.renderer.getContext(),
      info = gl.getExtension("WEBGL_debug_renderer_info");
    this.software =
      info &&
      /swiftshader|llvmpipe/i.test(
        gl.getParameter(info.UNMASKED_RENDERER_WEBGL),
      );
    this.renderer.outputColorSpace = T.SRGBColorSpace;
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.autoClear = false;
    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(72, 1, 0.075, 420);
    this.camera.rotation.order = "YXZ";
    this.modelScene = new T.Scene();
    this.modelCam = new T.PerspectiveCamera(60, 1, 0.035, 8);
    this.world = createWorld(
      this.scene,
      this.touch || this.software || settings.quality === "low"
        ? "low"
        : "high",
    );
    this.scene.environment = envTexture();
    this.scene.environmentIntensity = 0.52;
    this.modelScene.environment = this.scene.environment;
    this.modelScene.environmentIntensity = 1.12;
    this.weapon = createWeapon();
    this.modelScene.add(
      this.weapon.root,
      new T.HemisphereLight(0xf2f6fa, 0x4c4734, 1.5),
    );
    this.key = new T.DirectionalLight(0xffdbb1, 2.1);
    this.key.position.set(-2, 4, -3);
    this.modelScene.add(this.key);
    let rim = new T.DirectionalLight(0xbddff8, 1.8);
    rim.position.set(2, 2, 1);
    this.modelScene.add(rim);
    this.muzzle = new T.PointLight(0xffac55, 0, 16, 2);
    this.scene.add(this.muzzle);
    this.modelFlash = new T.PointLight(0xffb75d, 0, 4, 2);
    this.modelFlash.position.set(0, -0.02, -1.35);
    this.modelScene.add(this.modelFlash);
    this.template = makeEnemyTemplate();
    this.fxMat = new T.LineBasicMaterial({
      color: 0xffd899,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.enemyFxMat = new T.LineBasicMaterial({
      color: 0xff8d44,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
    });
    this.sparkMat = new T.SpriteMaterial({
      map: this.world.glow,
      color: 0xffc677,
      blending: T.AdditiveBlending,
      depthWrite: false,
    });
    this.last = performance.now();
    this.ratio = 1;
    this.resize();
    this.wire();
    this.reset(false);
    this.state = "ready";
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }
  resize() {
    let w = innerWidth,
      h = innerHeight;
    this.camera.aspect = this.modelCam.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.modelCam.updateProjectionMatrix();
    let q = this.settings.quality;
    this.ratio =
      q === "low"
        ? 0.73
        : q === "high"
          ? Math.min(1.5, devicePixelRatio)
          : Math.min(this.touch ? 1 : 1.25, devicePixelRatio);
    if (q === "auto")
      this.ratio = Math.min(
        this.ratio,
        Math.sqrt(
          (this.software ? 370000 : this.touch ? 740000 : 1450000) / (w * h),
        ),
      );
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(w, h, false);
  }
  clearInputs() {
    this.keys.clear();
    this.joy.x = this.joy.y = 0;
    this.fireHeld = this.aimHeld = false;
    this.lookTouch = null;
    this.lastPointer = null;
    this.ui.clearTouch();
  }
  wire() {
    window.addEventListener("resize", () => this.resize());
    window.addEventListener("keydown", (e) => {
      if (this.state !== "play") return;
      if (
        [
          "KeyW",
          "KeyS",
          "KeyD",
          "KeyA",
          "ArrowUp",
          "ArrowDown",
          "ArrowRight",
          "ArrowLeft",
          "Space",
          "Tab",
        ].includes(e.code)
      )
        e.preventDefault();
      this.keys.add(e.code);
      if (e.code === "KeyR" && !e.repeat) this.reload();
      if (["Escape", "KeyP"].includes(e.code)) this.ui.pause();
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
    window.addEventListener("blur", () => {
      if (this.state === "play") this.ui.pause();
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && this.state === "play") this.ui.pause();
    });
    document.addEventListener("pointerlockchange", () => {
      if (document.pointerLockElement === this.canvas) this.hadLock = true;
      else if (this.hadLock && this.state === "play") this.ui.pause();
      if (!document.pointerLockElement) this.hadLock = false;
    });
    const canvas = this.canvas;
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    canvas.addEventListener("pointerdown", (e) => {
      if (this.state !== "play") return;
      if (e.pointerType === "touch") {
        if (this.lookTouch == null) {
          this.lookTouch = e.pointerId;
          this.lastPointer = [e.clientX, e.clientY];
          canvas.setPointerCapture(e.pointerId);
        }
        return;
      }
      if (e.button === 0) {
        this.fireHeld = true;
        this.fire();
      }
      if (e.button === 2) this.aimHeld = true;
      if (!document.pointerLockElement) this.lock();
    });
    document.addEventListener("pointerup", (e) => {
      if (e.pointerId === this.lookTouch) {
        this.lookTouch = null;
        this.lastPointer = null;
      }
      if (e.pointerType !== "touch") {
        if (e.button === 0) this.fireHeld = false;
        if (e.button === 2) this.aimHeld = false;
      }
    });
    canvas.addEventListener("pointercancel", () => {
      this.lookTouch = null;
      this.fireHeld = false;
      this.aimHeld = false;
    });
    document.addEventListener("pointermove", (e) => {
      if (this.state !== "play") return;
      if (e.pointerType === "touch") {
        if (e.pointerId !== this.lookTouch || !this.lastPointer) return;
        this.look(
          e.clientX - this.lastPointer[0],
          e.clientY - this.lastPointer[1],
          this.touchLookScale(),
        );
        this.lastPointer = [e.clientX, e.clientY];
      } else if (document.pointerLockElement === canvas || e.target === canvas)
        this.look(e.movementX, e.movementY, 1);
    });
  }
  touchLookScale() {
    return (2.8 * 400) / Math.max(320, Math.min(innerHeight, innerWidth));
  }
  look(dx, dy, scale) {
    let k =
      0.00205 *
      (this.settings.sensitivity / 100) *
      scale *
      (1 - 0.32 * this.ads);
    this.yaw -= dx * k;
    this.pitch = clamp(this.pitch - dy * k, -1.36, 1.32);
    this.swayX = clamp(this.swayX - dx * 0.00014, -0.025, 0.025);
    this.swayY = clamp(this.swayY + dy * 0.0001, -0.017, 0.017);
  }
  lock() {
    if (this.touch || !this.canvas.requestPointerLock) return;
    try {
      const p = this.canvas.requestPointerLock();
      p?.catch(() => {});
    } catch {}
  }
  reset(fromCheckpoint) {
    if (!fromCheckpoint) {
      this.checkpoint = 0;
      this.savedElapsed = 0;
      this.savedKills = 0;
    }
    this.phase = this.checkpoint;
    this.elapsed = this.savedElapsed ?? 0;
    this.kills = this.savedKills ?? 0;
    this.time = 0;
    this.pos.set(
      0,
      1.71,
      this.phase === 0 ? 39 : this.phase === 1 ? -32 : -86.6,
    );
    this.yaw = 0;
    this.pitch = -0.018;
    this.hp = 100;
    this.ammo = 30;
    this.reserve = 180;
    this.recoil =
      this.ads =
      this.walk =
      this.reloadLeft =
      this.shotDelay =
      this.swayX =
      this.swayY =
      this.sprint =
        0;
    this.recover = 0;
    this.lastStep = 0;
    this.upload = -1;
    this.reinforced = false;
    this.pickup = -1;
    this.flash = 0;
    this.hurt = 0;
    this.clearInputs();
    for (const e of this.enemies) this.scene.remove(e.mesh);
    this.enemies = [];
    for (const f of this.fx) {
      this.scene.remove(f.o);
      if (f.o.isLine) f.o.geometry.dispose();
    }
    this.fx = [];
    this.spawn(this.phase === 0 ? 0 : this.phase === 1 ? 1 : 3);
    this.ui.phase(this.phase);
    this.ui.damage(0);
    this.ui.prompt("");
    this.syncHud();
    this.cameraUpdate();
    this.world.update(0, this.pos, 0);
  }
  spawn(w) {
    for (let i = 0; i < waves[w].length; i++) {
      let [x, z] = waves[w][i];
      const free = (a, b) =>
        !this.world.solid.some(
          (s) =>
            s.bottom < 1.8 &&
            s.top > 0.2 &&
            Math.abs(s.x - a) < s.w + 0.35 &&
            Math.abs(s.z - b) < s.d + 0.35,
        );
      if (!free(x, z)) {
        for (const [dx, dz] of [
          [0, 2.3],
          [2.3, 0],
          [-2.3, 0],
          [0, -2.3],
        ]) {
          if (free(x + dx, z + dz)) {
            x += dx;
            z += dz;
            break;
          }
        }
      }
      const mesh = this.template.clone(true);
      mesh.position.set(x, 0, z);
      mesh.rotation.y = Math.sin(i + z);
      this.scene.add(mesh);
      this.enemies.push({
        mesh,
        x,
        z,
        hp: 90,
        dead: -1,
        homeX: x,
        homeZ: z,
        alert: 0,
        cd: 1.8 + i * 0.5,
        seed: i * 1.8 + w,
        angle: Math.random() * 6,
        hit: 0,
        seen: false,
      });
    }
  }
  start(fromCheckpoint = false) {
    this.reset(fromCheckpoint);
    this.state = "play";
    this.last = performance.now();
    this.ui.radio(
      this.phase === 0
        ? "已抵达北港。沿码头前进，进入 07 号仓库。"
        : "已恢复检查点。继续前往标记位置。",
    );
    this.lock();
  }
  pause() {
    this.state = "paused";
    this.clearInputs();
    if (document.pointerLockElement) document.exitPointerLock();
  }
  resume() {
    this.state = "play";
    this.last = performance.now();
    this.clearInputs();
    this.lock();
  }
  canStand(x, z, r = 0.34) {
    if (Math.abs(x) > 18.1 || z > 44 || z < -125) return false;
    if (this.phase < 2 && z < -83) return false;
    return !this.world.solid.some(
      (b) =>
        b.bottom < 1.69 &&
        b.top > 0.21 &&
        Math.abs(x - b.x) < b.w + r &&
        Math.abs(z - b.z) < b.d + r,
    );
  }
  move(dx, dz) {
    if (this.canStand(this.pos.x + dx, this.pos.z)) this.pos.x += dx;
    if (this.canStand(this.pos.x, this.pos.z + dz)) this.pos.z += dz;
  }
  syncHud() {
    this.ui.stats(this.ammo, this.reserve, this.hp, this.reloadLeft > 0);
  }
  reload() {
    if (
      this.state !== "play" ||
      this.reloadLeft > 0 ||
      this.ammo === 30 ||
      this.reserve <= 0
    )
      return;
    this.reloadLeft = 1.52;
    this.aimHeld = false;
    this.snd.reload();
    this.syncHud();
  }
  impact(a, b, enemy = false) {
    let g = new T.BufferGeometry().setFromPoints([a, b]),
      l = new T.Line(g, enemy ? this.enemyFxMat : this.fxMat);
    this.scene.add(l);
    this.fx.push({ o: l, ttl: 0.059 });
    let sp = new T.Sprite(this.sparkMat);
    sp.scale.setScalar(enemy ? 0.14 : 0.22);
    sp.position.copy(b);
    this.scene.add(sp);
    this.fx.push({ o: sp, ttl: 0.093 });
  }
  fire() {
    if (this.shotDelay > 0 || this.reloadLeft > 0 || this.state !== "play")
      return;
    if (this.ammo <= 0) {
      this.reload();
      return;
    }
    this.ammo--;
    this.recoil = 1;
    this.flash = 0.086;
    this.shotDelay = 0.112;
    this.snd.shot();
    this.camera.rotation.set(this.pitch, this.yaw, 0, "YXZ");
    this.camera.getWorldDirection(dir);
    let spread = this.ads > 0.6 ? 0.0009 : 0.0035;
    dir.x += (Math.random() - 0.5) * spread;
    dir.y += (Math.random() - 0.5) * spread;
    dir.normalize();
    let from = this.camera.position,
      nearest = 90,
      target = null,
      head = false;
    for (let b of this.world.solid)
      nearest = Math.min(nearest, boxEntry(from, dir, b, nearest));
    for (const e of this.enemies) {
      if (e.hp <= 0) continue;
      let d = boxEntry(
        from,
        dir,
        { x: e.x, z: e.z, w: 0.305, d: 0.245, bottom: 0.07, top: 1.92 },
        nearest,
      );
      if (d < nearest) {
        nearest = d;
        target = e;
        head = from.y + dir.y * d > 1.58;
      }
      if (Math.hypot(e.x - this.pos.x, e.z - this.pos.z) < 38) e.alert = 7;
    }
    if (target) {
      target.hp -= head ? 100 : 48;
      target.hit = 0.18;
      this.ui.hit();
      this.snd.hit();
      if (target.hp <= 0) {
        this.kills++;
        target.dead = 0.0;
      }
    }
    let end = from.clone().addScaledVector(dir, nearest);
    this.impact(
      from
        .clone()
        .addScaledVector(dir, 0.7)
        .add(new T.Vector3(0.12, -0.1, 0)),
      end,
    );
    this.pitch = Math.min(
      1.32,
      this.pitch + 0.006 * (this.ads > 0.5 ? 0.6 : 1),
    );
    this.syncHud();
  }
  hurtPlayer(n) {
    this.hp = Math.max(0, this.hp - n);
    this.hurt = 0.58;
    this.recover = 6;
    this.snd.burst(0.15, 0.17, 650);
    this.syncHud();
    if (this.hp <= 0) this.finish(false);
  }
  finish(won) {
    this.state = "ended";
    this.clearInputs();
    if (document.pointerLockElement) document.exitPointerLock();
    this.ui.end(won, this.elapsed, this.kills);
  }
  ai(dt) {
    const p = this.pos;
    for (const e of this.enemies) {
      if (e.hp <= 0) {
        e.dead += dt;
        e.mesh.rotation.x = lerp(0, -1.49, Math.min(1, e.dead * 3.5));
        e.mesh.position.y = Math.max(-0.37, -e.dead * 0.8);
        if (e.dead > 9) e.mesh.visible = false;
        continue;
      }
      let dx = p.x - e.x,
        dz = p.z - e.z,
        d = Math.hypot(dx, dz);
      e.hit = Math.max(0, e.hit - dt);
      e.cd -= dt;
      e.alert -= dt;
      const origin = new T.Vector3(e.x, 1.48, e.z);
      aimVec.copy(p).sub(origin).normalize();
      let los =
        d < 43 &&
        !this.world.solid.some(
          (b) => boxEntry(origin, aimVec, b, d - 0.28) < d - 0.28,
        );
      if (
        los &&
        d < 30 &&
        (d < 7 ||
          Math.sin(e.mesh.rotation.y) * dx + Math.cos(e.mesh.rotation.y) * dz >
            d * 0.1)
      )
        e.alert = 6;
      e.seen = los && e.alert > 0;
      let tx = e.homeX + Math.sin(this.time * 0.39 + e.seed) * 2.35,
        tz = e.homeZ + Math.cos(this.time * 0.34 + e.seed) * 0.78;
      if (e.seen) {
        e.mesh.rotation.y = Math.atan2(dx, dz);
        tx = e.homeX + Math.sin(this.time * 0.68 + e.seed) * 2.15;
        if (d > 15) tz = Math.min(e.homeZ + 5, Math.max(e.homeZ - 5, p.z));
        if (e.cd <= 0 && e.hit <= 0) {
          e.cd = 1.45 + Math.random() * 1.45;
          const hit = Math.random() < (d < 14 ? 0.62 : 0.4);
          let endpoint = p
            .clone()
            .add(
              new T.Vector3(
                (Math.random() - 0.5) * 1.5,
                -0.42 + Math.random() * 0.9,
                0,
              ),
            );
          this.impact(
            new T.Vector3(e.x + 0.04, 1.35, e.z).addScaledVector(aimVec, 0.63),
            endpoint,
            true,
          );
          this.snd.shot(true);
          if (hit) this.hurtPlayer(5 + Math.random() * 4);
          if (this.state !== "play") return;
        }
      } else
        e.mesh.rotation.y += Math.sin(this.time * 0.73 + e.seed) * dt * 0.32;
      const mx = tx - e.x,
        mz = tz - e.z,
        md = Math.hypot(mx, mz);
      let s = Math.min(md, dt * (e.seen ? 0.9 : 0.6));
      if (md > 0.08 && d > 1.1) {
        let nx = e.x + (mx / md) * s,
          nz = e.z + (mz / md) * s;
        const free = (x, z) =>
          !this.world.solid.some(
            (b) =>
              b.bottom < 1.7 &&
              b.top > 0.2 &&
              Math.abs(x - b.x) < b.w + 0.23 &&
              Math.abs(z - b.z) < b.d + 0.23,
          );
        if (free(nx, e.z)) e.x = nx;
        if (free(e.x, nz)) e.z = nz;
      }
      e.mesh.position.set(e.x, 0, e.z);
      e.mesh.children[0].rotation.z = e.hit > 0.01 ? -0.11 : 0;
      e.mesh.children[1].rotation.x =
        Math.sin(this.time * 5.4 + e.seed) * Math.min(md, 0.8) * 0.3;
      e.mesh.children[2].rotation.x = -e.mesh.children[1].rotation.x;
    }
  }
  checkpointAt(n) {
    this.phase = this.checkpoint = n;
    this.savedKills = this.kills;
    this.savedElapsed = this.elapsed;
    this.reserve = Math.max(this.reserve, 150);
    this.hp = Math.max(this.hp, 78);
    this.ui.phase(n);
    this.syncHud();
    this.snd.ping();
  }
  mission(dt) {
    const p = this.pos;
    let goal = sectors[this.phase],
      distance = Math.hypot(goal.x - p.x, goal.z - p.z),
      prompt = "";
    if (this.phase === 0 && p.z < -29.8 && Math.abs(p.x) < 6.1) {
      this.checkpointAt(1);
      this.spawn(1);
      this.ui.radio("检查点已保存。找到仓库深处的终端，传送货运舱单。");
    } else if (this.phase === 1) {
      if (this.upload < 0 && distance < 3.25) {
        this.upload = 0;
        this.spawn(2);
        this.snd.ping();
        this.ui.radio("链路已建立。守住终端附近，等待舱单传输。");
      }
      if (this.upload >= 0) {
        if (distance < 12) this.upload += dt;
        if (this.upload >= 13 && !this.reinforced) {
          this.reinforced = true;
          this.spawn(5);
          this.ui.radio("发现新的敌方信号。舱单传输已过半。");
        }
        prompt =
          distance < 12
            ? "舱单传输  " +
              Math.min(100, Math.floor((this.upload / 27) * 100)) +
              "%"
            : "返回终端附近 · 传输暂停";
        if (this.upload >= 27) {
          this.checkpointAt(2);
          this.spawn(3);
          this.ui.radio("舱单已收到。穿过仓库后门，前往绿色撤离信标。");
          prompt = "";
        }
      } else if (p.z < -81) prompt = "后门已锁定 · 先接入仓库终端";
    } else if (this.phase === 2) {
      if (this.pickup < 0 && distance < 4.3) {
        this.pickup = 0;
        this.spawn(4);
        this.ui.radio("已确认信标。留在撤离区，等待接应。");
        this.snd.ping();
      }
      if (this.pickup >= 0) {
        if (distance < 6) this.pickup += dt;
        prompt =
          distance < 6
            ? "撤离倒计时  " + Math.max(0, Math.ceil(12 - this.pickup)) + " s"
            : "返回绿色撤离区";
        if (this.pickup >= 12) {
          this.finish(true);
          return;
        }
      }
    }
    if (this.reloadLeft > 0) prompt = "更换弹匣…";
    else if (this.ammo === 0 && !prompt)
      prompt = this.reserve ? "弹匣已空 · 换弹" : "弹药耗尽 · 前往任务目标";
    this.ui.prompt(prompt);
  }
  cameraUpdate() {
    this.camera.position.copy(this.pos);
    this.camera.position.y += Math.sin(this.walk * 2) * 0.017;
    this.camera.rotation.set(this.pitch, this.yaw, 0, "YXZ");
    this.camera.fov = 72 - this.ads * 19 + this.sprint * 4;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }
  frame(dt) {
    this.time += dt;
    this.elapsed += dt;
    this.shotDelay = Math.max(0, this.shotDelay - dt);
    this.flash = Math.max(0, this.flash - dt);
    this.hurt = Math.max(0, this.hurt - dt);
    this.ui.damage(this.hurt * 1.6);
    this.recoil *= Math.exp(-dt * 23);
    this.swayX *= Math.exp(-dt * 9);
    this.swayY *= Math.exp(-dt * 9);
    this.recover -= dt;
    if (this.recover < 0 && this.hp > 0 && this.hp < 100) {
      this.hp = Math.min(100, this.hp + dt * 4.0);
      this.syncHud();
    }
    if (this.reloadLeft > 0) {
      this.reloadLeft -= dt;
      if (this.reloadLeft <= 0) {
        this.reloadLeft = 0;
        let add = Math.min(30 - this.ammo, this.reserve);
        this.ammo += add;
        this.reserve -= add;
        this.syncHud();
      }
    }
    const key = (...s) => (s.some((k) => this.keys.has(k)) ? 1 : 0);
    let x = key("KeyD", "ArrowRight") - key("KeyA", "ArrowLeft") + this.joy.x,
      z = key("KeyW", "ArrowUp") - key("KeyS", "ArrowDown") - this.joy.y,
      l = Math.hypot(x, z);
    if (l > 1) {
      x /= l;
      z /= l;
    }
    let sprint =
      (key("ShiftLeft", "ShiftRight") || (this.touch && this.joy.y < -0.88)) &&
      l > 0.1 &&
      !this.aimHeld &&
      !this.fireHeld &&
      !this.reloadLeft;
    this.sprint = lerp(this.sprint, sprint ? 1 : 0, 1 - Math.exp(-dt * 8));
    this.ads = lerp(
      this.ads,
      this.aimHeld && !this.reloadLeft ? 1 : 0,
      1 - Math.exp(-dt * 15),
    );
    let speed = (sprint ? 5.65 : this.aimHeld ? 2.05 : 3.65) * dt;
    this.move(
      (x * Math.cos(this.yaw) - z * Math.sin(this.yaw)) * speed,
      (-x * Math.sin(this.yaw) - z * Math.cos(this.yaw)) * speed,
    );
    if (l > 0.05) {
      this.walk += speed * l * 2.4;
      if (this.walk - this.lastStep > Math.PI) {
        this.snd.step();
        this.lastStep = this.walk;
      }
    }
    this.cameraUpdate();
    if (this.fireHeld) this.fire();
    this.ai(dt);
    if (this.state !== "play") return;
    this.mission(dt);
    if (this.state !== "play") return;
    for (let i = this.fx.length - 1; i >= 0; i--) {
      let f = this.fx[i];
      f.ttl -= dt;
      if (f.ttl <= 0) {
        this.scene.remove(f.o);
        if (f.o.isLine) f.o.geometry.dispose();
        this.fx.splice(i, 1);
      }
    }
    const inside =
      this.pos.z < -29 && this.pos.z > -85 && Math.abs(this.pos.x) < 16.5;
    this.snd.weather(inside);
    this.key.color.setHex(inside ? 0xd8f0ff : 0xffd9ae);
    this.world.update(this.time, this.pos, this.flash * 10);
    this.muzzle.position.copy(this.pos);
    this.camera.getWorldDirection(dir);
    this.muzzle.position.addScaledVector(dir, 0.95);
    this.muzzle.intensity = this.flash * 470;
    this.modelFlash.intensity = this.flash * 28;
    this.weapon.pose({
      time: this.time,
      walk: this.walk,
      ads: this.ads,
      recoil: this.recoil,
      reload: this.reloadLeft ? 1 - this.reloadLeft / 1.52 : 0,
      sprint: this.sprint,
      swayX: this.swayX,
      swayY: this.swayY,
    });
    let goal = sectors[this.phase];
    projected
      .set(goal.x, this.phase === 1 ? 2.1 : 2.5, goal.z)
      .project(this.camera);
    this.ui.hud(
      this,
      projected,
      Math.hypot(this.pos.x - goal.x, this.pos.z - goal.z),
    );
  }
  render() {
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    this.renderer.clearDepth();
    this.renderer.render(this.modelScene, this.modelCam);
  }
  loop(now) {
    requestAnimationFrame(this.loop);
    let dt = Math.min(0.6, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    if (this.state === "play") {
      const steps = Math.max(1, Math.ceil(dt * 30));
      for (let i = 0; i < steps && this.state === "play"; i++)
        this.frame(dt / steps);
      this.render();
    }
  }
}
