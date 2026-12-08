import "./style.css";
import { Soundscape } from "./audio.js";
const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)],
  body = document.body,
  panel = $("#panel");
const coarse =
  matchMedia("(pointer:coarse)").matches || navigator.maxTouchPoints > 0;
body.classList.toggle("touch", coarse);
let saved = {};
try {
  saved = JSON.parse(localStorage.getItem("nightfall.settings") || "{}");
} catch {}
const settings = {
  quality: "auto",
  sensitivity: 100,
  volume: 65,
  muted: false,
  ...saved,
};
const sound = new Soundscape();
let game = null,
  loading = false,
  which = "",
  returnTo = "",
  radioTimer,
  hitTimer;
const persist = () => {
  try {
    localStorage.setItem("nightfall.settings", JSON.stringify(settings));
  } catch {}
};
function syncSound() {
  sound.volume = settings.volume / 100;
  sound.muted = settings.muted;
  sound.set();
  $("#audioBtn use").setAttribute("href", settings.muted ? "#mute" : "#sound");
  $("#audioBtn").title = $("#audioBtn").ariaLabel = settings.muted
    ? "开启声音"
    : "静音";
  $("#audioBtn").setAttribute("aria-pressed", String(settings.muted));
}
syncSound();
$("#audioBtn").onclick = () => {
  sound.init();
  settings.muted = !settings.muted;
  syncSound();
  persist();
};
$("#fullBtn").onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    ui.radio("当前窗口无法切换全屏，可在独立浏览器标签页打开。");
  }
};
let compassLast = -999;
function compass(bearing) {
  bearing = (Math.round(bearing) + 360) % 360;
  if (bearing === compassLast) return;
  compassLast = bearing;
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  let html = "";
  let start = Math.floor(bearing / 5) * 5 - 50;
  for (let a = start; a <= bearing + 49; a += 5) {
    let v = ((a % 360) + 360) % 360,
      major = v % 15 === 0,
      card = v % 45 === 0;
    html +=
      '<span class="' +
      (card ? "cardinal" : major ? "" : "minor") +
      '" style="left:' +
      (50 + (a - bearing) * 1.05) +
      '%">' +
      (card ? dirs[v / 45] : major ? v : "") +
      "</span>";
  }
  $("#bearings").innerHTML = html;
  $("#degree").textContent = String(bearing).padStart(3, "0") + "°";
}
let timeVisible = -1;
const map = $("#minimap"),
  ctx = map.getContext("2d");
function minimap(g) {
  const w = map.width,
    h = map.height,
    x = g ? g.pos.x : 0,
    z = g ? g.pos.z : 37,
    angle = g ? g.yaw : 0,
    sc = 3.15;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#182322";
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.translate(w * 0.49, h * 0.66);
  ctx.scale(sc, sc);
  ctx.rotate(-0.22);
  ctx.translate(-x, -z);
  ctx.lineWidth = 0.24;
  ctx.strokeStyle = "#81928a42";
  for (let n = -160; n < 125; n += 5) {
    ctx.beginPath();
    ctx.moveTo(-100, n);
    ctx.lineTo(100, n);
    ctx.moveTo(n, -170);
    ctx.lineTo(n, 120);
    ctx.stroke();
  }
  function rect(rx, rz, rw, rd, fill = "#66746e") {
    ctx.fillStyle = fill;
    ctx.strokeStyle = "#8d9c906e";
    ctx.lineWidth = 0.3;
    ctx.fillRect(rx, rz, rw, rd);
    ctx.strokeRect(rx, rz, rw, rd);
    if (rd > 6 && rw > 2) {
      ctx.strokeStyle = "#27332f9c";
      for (let t = 1; t < rd; t += 1.1) {
        ctx.beginPath();
        ctx.moveTo(rx + 0.25, rz + t);
        ctx.lineTo(rx + rw - 0.25, rz + t);
        ctx.stroke();
      }
    }
  }
  if (g) {
    for (const b of g.world.solid) {
      if (b.bottom > 1.7 || Math.abs(b.z - z) > 65) continue;
      rect(
        b.x - b.w,
        b.z - b.d,
        b.w * 2,
        b.d * 2,
        b.top > 3 ? "#65726c" : "#46524c",
      );
    }
  } else {
    for (let j = -1; j < 8; j++)
      for (let s of [-1, 1])
        for (let i = 0; i < 4; i++) {
          let tx = s * (11 + i * 7 + ((j * 3 + i) % 4));
          rect(
            tx - 1.7,
            -30 + j * 13 + (i % 2) * 4,
            3.4,
            10.8,
            i % 2 ? "#596761" : "#62706a",
          );
        }
    rect(-7, 6, 3, 11);
    rect(5, 17, 1.8, 2);
    rect(-14, -32, 29, 4);
  }
  const goals = [
      { x: 0, z: -29 },
      { x: 9, z: -70 },
      { x: -4, z: -120 },
    ],
    target = goals[g?.phase ?? 0];
  ctx.strokeStyle = "#cce5a07d";
  ctx.lineWidth = 0.48;
  ctx.setLineDash([1.3, 1.65]);
  ctx.beginPath();
  ctx.moveTo(x, z);
  ctx.lineTo(x - 1, (z + target.z) / 2);
  ctx.lineTo(target.x, target.z);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = "#d3f77c";
  ctx.save();
  ctx.translate(target.x, target.z);
  ctx.rotate(Math.PI / 4);
  ctx.strokeStyle = "#d3f77c";
  ctx.strokeRect(-1.3, -1.3, 2.6, 2.6);
  ctx.restore();
  if (g)
    for (let e of g.enemies) {
      if (e.hp > 0 && e.seen) {
        ctx.fillStyle = "#f59d71";
        ctx.beginPath();
        ctx.arc(e.x, e.z, 0.68, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  ctx.translate(x, z);
  ctx.rotate(-angle);
  let grd = ctx.createRadialGradient(0, 0, 0, 0, 0, 17);
  grd.addColorStop(0, "#d6ff846b");
  grd.addColorStop(1, "#d6ff8400");
  ctx.fillStyle = grd;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, 17, -2.16, -0.98);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, -3.1);
  ctx.lineTo(1.8, 1.9);
  ctx.lineTo(0, 1);
  ctx.lineTo(-1.8, 1.9);
  ctx.closePath();
  ctx.fillStyle = "#d6ff83";
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = "#141e19cf";
  ctx.fillRect(w - 34, 6, 26, 27);
  ctx.fillStyle = "#dae7d3";
  ctx.font = "bold 17px monospace";
  ctx.fillText("N", w - 26, 26);
  ctx.fillStyle = "#cfddc8";
  ctx.fillRect(12, h - 15, 50, 2);
  ctx.fillRect(12, h - 20, 2, 7);
  ctx.fillRect(60, h - 20, 2, 7);
  ctx.font = "14px monospace";
  ctx.fillText("10m", 70, h - 9);
}
function clock(t) {
  const sec = 23 * 3600 + 48 * 60 + 6 + Math.floor(t);
  return (
    [Math.floor(sec / 3600) % 24, Math.floor(sec / 60) % 60, sec % 60]
      .map((a) => String(a).padStart(2, "0"))
      .join(":") + " LOCAL"
  );
}
function state(s) {
  body.dataset.state = s;
  body.classList.remove("ads");
  let labels = {
    menu: ["待命中", "STANDBY"],
    loading: ["载入中", "LOADING"],
    play: ["行动中", "IN FIELD"],
    paused: ["已暂停", "PAUSED"],
    ended: ["行动结束", "DEBRIEF"],
  };
  $("#stateText").textContent = labels[s][0];
  $("#footCode").textContent = labels[s][1];
}
function resetHud() {
  compass(345);
  minimap();
  $("#waypoint").style.cssText = "";
  $("#wayDist").textContent = "68 m";
  $("#localtime").textContent = clock(0);
  ui.phase(0);
  ui.stats(30, 180, 100, false);
  ui.prompt("");
  ui.damage(0);
  $("#radio").style.display = "none";
  $("#centerReticle").style.opacity = "1";
}
function openPanel(id, code, title, html, back = "") {
  which = id;
  returnTo = back;
  $("#panelCode").textContent = code;
  $("#panelTitle").textContent = title;
  $("#panelBody").innerHTML = html;
  $("#closePanel").hidden = id === "end";
  if (!panel.open) panel.showModal();
  $("#closePanel").style.display = id === "end" ? "none" : "";
}
function closePanel() {
  if (which === "end") return;
  if (which === "pause") {
    resume();
    return;
  }
  let back = returnTo;
  which = "";
  if (back === "pause") {
    pausePanel();
    return;
  }
  if (panel.open) panel.close();
}
panel.addEventListener("cancel", (e) => {
  e.preventDefault();
  closePanel();
});
$("#closePanel").onclick = closePanel;
panel.addEventListener("click", (e) => {
  if (e.target === panel) {
    const r = panel.getBoundingClientRect();
    if (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    )
      closePanel();
  }
});
function guide() {
  let back = which === "pause" ? "pause" : "";
  openPanel(
    "guide",
    "FIELD MANUAL",
    "操作指南",
    (coarse
      ? ""
      : '<div class="row"><span>移动</span><kbd>W A S D</kbd></div><div class="row"><span>转动视角</span><kbd>移动鼠标</kbd></div><div class="row"><span>射击 / 瞄准</span><kbd>左键 / 按住右键</kbd></div><div class="row"><span>换弹 / 疾跑</span><kbd>R / Shift</kbd></div><div class="row"><span>暂停</span><kbd>Esc / P</kbd></div>') +
      '<p class="touch-guide">手机可横屏游玩。拖动左侧摇杆移动，滑动右侧画面转向。点击准星切换瞄准，按住射击键开火，点击环形箭头换弹。</p><button class="primary" id="okay">返回</button>',
    back,
  );
  $("#okay").onclick = closePanel;
}
function settingsPanel() {
  if (game?.state === "play") ui.pause();
  let back = which === "pause" ? "pause" : "";
  openPanel(
    "settings",
    "SYSTEM CONFIG",
    "设置",
    '<label class="row">画面质量<select id="quality"><option value="auto">自适应</option><option value="high">高画质</option><option value="low">流畅</option></select></label><label class="row"><span>视角灵敏度 <small id="sVal"></small></span><input type="range" id="sensitivity" min="40" max="180" step="5"></label><label class="row"><span>总音量 <small id="vVal"></small></span><input type="range" id="volume" min="0" max="100" step="5"></label><button class="primary" id="okay">完成</button>',
    back,
  );
  for (let key of ["quality", "sensitivity", "volume"]) {
    let el = $("#" + key);
    el.value = settings[key];
    el.oninput = () => {
      settings[key] = key === "quality" ? el.value : Number(el.value);
      if (key === "quality") game?.resize();
      if (key === "volume") {
        settings.muted = false;
        sound.init();
        syncSound();
      }
      values();
      persist();
    };
  }
  function values() {
    $("#sVal").textContent = settings.sensitivity + "%";
    $("#vVal").textContent = settings.volume + "%";
  }
  values();
  $("#okay").onclick = closePanel;
}
function pausePanel() {
  openPanel(
    "pause",
    "MISSION PAUSED",
    "行动暂停",
    '<button class="primary" id="continue">继续行动</button><button class="secondary" id="config">设置</button><button class="secondary" id="manual">操作指南</button><button class="secondary" id="back">返回战役终端</button>',
  );
  $("#continue").onclick = resume;
  $("#config").onclick = settingsPanel;
  $("#manual").onclick = guide;
  $("#back").onclick = toMenu;
}
function resume() {
  panel.close();
  which = "";
  state("play");
  game.resume();
}
function toMenu() {
  panel.close();
  which = "";
  if (game) {
    game.pause();
    game.state = "ready";
  }
  state("menu");
  resetHud();
  $("#startBtn").focus();
}
const ui = {
  pause() {
    if (game?.state !== "play") return;
    game.pause();
    state("paused");
    pausePanel();
  },
  phase(n) {
    $("#phaseNum").textContent = "0" + (n + 1) + " / 03";
    $("#objectiveText").textContent = [
      "潜入港区仓库",
      "接入仓库终端",
      "抵达撤离点",
    ][n];
    $$(".progressrails i").forEach((e, i) => e.classList.toggle("on", i <= n));
  },
  stats(ammo, reserve, hp, loading) {
    $("#ammo").textContent = String(ammo).padStart(2, "0");
    $("#reserve").textContent = String(reserve).padStart(3, "0");
    $("#hpnum").textContent = Math.ceil(hp);
    $("#hpbar").style.width = hp + "%";
    $("#hpbar").style.background = hp < 30 ? "#f19676" : "";
    $("#ammo").style.color = loading ? "#b7c2ae" : ammo < 6 ? "#edaa81" : "";
    let bars = $("#cartridges");
    if (!bars.children.length) bars.innerHTML = "<i></i>".repeat(15);
    Array.from(bars.children).forEach(
      (i, n) => (i.style.opacity = n < Math.ceil(ammo / 2) ? "1" : ".18"),
    );
  },
  radio(msg) {
    clearTimeout(radioTimer);
    $("#radio p").textContent = msg;
    $("#radio").style.display = "block";
    radioTimer = setTimeout(() => ($("#radio").style.display = "none"), 4700);
  },
  hit() {
    clearTimeout(hitTimer);
    $("#hitmark").style.display = "block";
    hitTimer = setTimeout(() => ($("#hitmark").style.display = "none"), 120);
  },
  damage(v) {
    $("#damage").style.opacity = v;
  },
  prompt(s) {
    let p = $("#actionPrompt");
    if (s === p.textContent) return;
    p.textContent = s;
    p.style.display = s ? "block" : "none";
  },
  clearTouch() {
    if ($("#joy b")) $("#joy b").style.transform = "";
    $("#touchAim").classList.remove("active");
  },
  hud(g, proj, d) {
    let now = Math.floor(g.time * 10);
    if (now === timeVisible) return;
    timeVisible = now;
    compass(345 - (g.yaw * 180) / Math.PI);
    minimap(g);
    $("#localtime").textContent = clock(g.elapsed);
    body.classList.toggle("ads", g.ads > 0.65);
    $("#touchAim").classList.toggle("active", g.aimHeld);
    let wp = $("#waypoint");
    wp.style.display =
      proj.z < 1 && Math.abs(proj.x) < 0.96 && Math.abs(proj.y) < 0.82 && d > 2
        ? "grid"
        : "none";
    wp.style.left = (proj.x * 0.5 + 0.5) * 100 + "%";
    wp.style.top = (-proj.y * 0.5 + 0.5) * 100 + "%";
    $("#wayDist").textContent = Math.round(d) + " m";
  },
  end(won, t, kills) {
    state("ended");
    $("#radio").style.display = "none";
    ui.prompt("");
    ui.damage(0);
    sound.ping();
    openPanel(
      "end",
      won ? "MISSION COMPLETE" : "SIGNAL LOST",
      won ? "撤离成功" : "行动失败",
      "<p>" +
        (won
          ? "舱单已送达指挥中心。你已安全撤离北港。"
          : "行动信号中断。可以从最近的检查点重新部署。") +
        '</p><div class="result-stats"><span>行动用时<b>' +
        Math.floor(t / 60) +
        ":" +
        String(Math.floor(t % 60)).padStart(2, "0") +
        "</b></span><span>击退敌人<b>" +
        kills +
        '</b></span></div><button class="primary" id="retry">' +
        (won ? "再次行动" : "从检查点重试") +
        '</button><button class="secondary" id="back">返回战役终端</button>',
    );
    $("#retry").onclick = () => start(!won);
    $("#back").onclick = toMenu;
  },
};
async function start(checkpoint = false) {
  if (loading) return;
  loading = true;
  if (panel.open) panel.close();
  which = "";
  sound.init();
  if (!game) {
    state("loading");
    $("#startBtn").disabled = true;
    $("#startBtn").innerHTML = '<span class="play-tri"></span>正在载入港区…';
    try {
      const { Game } = await import("./game.js");
      game = new Game($("#view"), settings, sound, ui);
    } catch (e) {
      console.error(e);
      state("menu");
      openPanel(
        "error",
        "RENDERER STATUS",
        "无法进入关卡",
        '<p>请在支持 WebGL 2 的浏览器中打开游戏，并启用硬件加速。</p><button id="okay" class="primary">返回</button>',
      );
      $("#okay").onclick = closePanel;
      loading = false;
      $("#startBtn").disabled = false;
      $("#startBtn").innerHTML =
        '<span class="play-tri"></span>开始行动 <kbd>ENTER ↵</kbd>';
      return;
    }
  }
  $("#startBtn").disabled = false;
  $("#startBtn").innerHTML =
    '<span class="play-tri"></span>开始行动 <kbd>ENTER ↵</kbd>';
  loading = false;
  timeVisible = -1;
  state("play");
  game.start(checkpoint);
}
$("#startBtn").onclick = () => start();
$("#guideBtn").onclick = guide;
$("#settingsBtn").onclick = settingsPanel;
$("#pauseBtn").onclick = ui.pause;
window.addEventListener("keydown", (e) => {
  if (
    e.code === "Enter" &&
    !panel.open &&
    body.dataset.state === "menu" &&
    (document.activeElement === body ||
      document.activeElement === $("#startBtn"))
  ) {
    e.preventDefault();
    start();
  }
});
let joyId = null;
const joy = $("#joy");
function stick(e) {
  if (!game || e.pointerId !== joyId) return;
  let r = joy.getBoundingClientRect(),
    x = (e.clientX - r.left - r.width / 2) / (r.width * 0.35),
    y = (e.clientY - r.top - r.height / 2) / (r.height * 0.35),
    l = Math.max(1, Math.hypot(x, y));
  game.joy.x = x / l;
  game.joy.y = y / l;
  $("#joy b").style.transform =
    "translate(" +
    (x / l) * r.width * 0.27 +
    "px," +
    (y / l) * r.height * 0.27 +
    "px)";
}
joy.onpointerdown = (e) => {
  joyId = e.pointerId;
  joy.setPointerCapture(joyId);
  stick(e);
};
joy.onpointermove = stick;
joy.onpointerup = joy.onpointercancel = () => {
  if (game) game.joy = { x: 0, y: 0 };
  joyId = null;
  $("#joy b").style.transform = "";
};
$("#touchAim").onpointerdown = (e) => {
  e.preventDefault();
  if (game) game.aimHeld = !game.aimHeld;
};
$("#touchReload").onpointerdown = (e) => {
  e.preventDefault();
  game?.reload();
};
let fire = $("#touchFire");
let firingFinger = null;
fire.onpointerdown = (e) => {
  e.preventDefault();
  if (firingFinger) return;
  firingFinger = { id: e.pointerId, x: e.clientX, y: e.clientY };
  fire.setPointerCapture(e.pointerId);
  if (game) {
    game.fireHeld = true;
    game.fire();
  }
};
fire.onpointermove = (e) => {
  if (!game || game.state !== "play" || firingFinger?.id !== e.pointerId)
    return;
  game.look(
    e.clientX - firingFinger.x,
    e.clientY - firingFinger.y,
    game.touchLookScale(),
  );
  firingFinger.x = e.clientX;
  firingFinger.y = e.clientY;
};
fire.onpointerup =
  fire.onpointercancel =
  fire.onlostpointercapture =
    (e) => {
      if (firingFinger?.id !== e.pointerId) return;
      firingFinger = null;
      if (game) game.fireHeld = false;
    };
resetHud();
