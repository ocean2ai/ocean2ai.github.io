// 홈 도면의 네 장면. 정지 도면(sea-figure.svg) 위에 Canvas를 겹쳐 그린다.
// 각 장면은 시각 t(0~8초)만으로 그림이 정해진다. 그래서 정지 화면도 같은 함수로 그린다.
(() => {
  const figure = document.querySelector(".h-figure");
  const stage = figure && figure.querySelector(".h-stage");
  const svg = stage && stage.querySelector(".fig-sea");
  const canvas = stage && stage.querySelector("canvas");
  const ctx = canvas && canvas.getContext && canvas.getContext("2d");
  if (!svg || !ctx) return;

  const controls = figure.querySelector(".h-controls");
  const tabs = [...figure.querySelectorAll("[role=tab]")];
  const note = figure.querySelector(".h-note");
  const button = figure.querySelector(".h-pause");

  const DURATION = 8;
  const STILL = 7;   // 정지 화면으로 보여줄 시각. 이때는 모든 장면이 완성되어 있다
  const C = { panel: "#0b2435", land: "#17384a", text: "#e6f1f5", muted: "#9db4c0", sea: "#4fd1c5", depth: "#2a5a73" };
  const TAU = Math.PI * 2;

  // ── 도면 좌표. 정지 도면에서 읽는다 ─────────────────────
  const shape = (selector) => new Path2D(svg.querySelector(selector).getAttribute("d"));
  const zones = [
    { key: "tour", x: 202, y: 136, name: "해양관광" },
    { key: "fish", x: 364, y: 122, name: "어업활동보호" },
    { key: "port", x: 222, y: 232, name: "항만·항행", minor: true },
    { key: "eco", x: 240, y: 384, name: "환경·생태계관리", minor: true },
    { key: "energy", x: 474, y: 386, name: "에너지개발" },
  ].map((zone) => ({ ...zone, path: shape("#sea-z-" + zone.key) }));
  const zone = Object.fromEntries(zones.map((z) => [z.key, z.path]));
  const lands = [...svg.querySelectorAll(".s-land")].map((e) => new Path2D(e.getAttribute("d")));
  const depths = [...svg.querySelectorAll("#sea-depth path")].map((e) => new Path2D(e.getAttribute("d")));
  // 육지와 섬을 뺀 바다. 구역을 칠할 때 이 밖으로 나가지 않게 한다
  const water = new Path2D("M0 0H640V560H0Z");
  lands.forEach((land) => water.addPath(land));
  const boat = shape("#sea-boat"), ship = shape("#sea-ship");
  const turbines = [...svg.querySelectorAll("#sea-turbines use")].map((e) => [+e.getAttribute("x"), +e.getAttribute("y")]);

  // 항로를 같은 간격의 점으로 바꾼다
  function sample(d) {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", d);
    const length = path.getTotalLength(), points = [];
    for (let i = 0; i <= 80; i++) {
      const p = path.getPointAtLength(length * i / 80);
      points.push([p.x, p.y]);
    }
    return points;
  }
  const LANE = sample(svg.querySelector(".s-lane-glow").getAttribute("d"));
  const DETOUR = sample("M184 251C250 248 300 262 340 310S430 384 500 380S590 326 640 318");
  // 장면에서만 쓰는 가상의 구역
  const CANDIDATE = new Path2D("M440 122L612 126L618 232L446 236Z");
  const FARM = new Path2D("M410 212L556 234L548 326L404 304Z");

  // ── 계산 도구 ─────────────────────────────────────────
  const clamp = (v) => Math.min(1, Math.max(0, v));
  const ease = (v) => v * v * (3 - 2 * v);
  const ramp = (t, from, to) => ease(clamp((t - from) / (to - from)));
  const mix = (a, b, k) => a + (b - a) * k;
  function random(seed) {   // 볼 때마다 같은 배치가 나오게 한다
    return () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let r = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ── 그리기 도구 ───────────────────────────────────────
  let scale = 1, small = false;

  function faded(alpha, draw) {
    if (alpha <= 0) return;
    ctx.save();
    ctx.globalAlpha *= alpha;
    draw();
    ctx.restore();
  }
  function line(path, color, width = 1, dash = []) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.stroke(path);
    ctx.setLineDash([]);
  }
  function fill(path, color) {
    ctx.fillStyle = color;
    ctx.fill(path);
  }
  function text(value, x, y, { color = C.text, weight = 600, align = "center", alpha = 1 } = {}) {
    faded(alpha, () => {
      ctx.font = `${weight} ${Math.max(14, 12.5 / scale)}px "Pretendard Variable", Pretendard, "Malgun Gothic", sans-serif`;
      ctx.textAlign = align;
      ctx.lineJoin = "round";
      ctx.strokeStyle = C.panel;
      ctx.lineWidth = 5;
      ctx.strokeText(value, x, y);
      ctx.fillStyle = color;
      ctx.fillText(value, x, y);
    });
  }
  function vessel(path, x, y, angle, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    fill(path, C.panel);
    line(path, color, 1.5);
    ctx.restore();
  }
  function turbine(x, y, spin, alpha = 1) {
    faded(alpha, () => {
      ctx.translate(x, y);
      const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 15);
      glow.addColorStop(0, "rgba(79,209,197,.32)");
      glow.addColorStop(1, "rgba(79,209,197,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(-15, -15, 30, 30);
      const p = new Path2D("M0 0V13");
      for (let i = 0; i < 3; i++) {
        const a = spin + i * TAU / 3;
        p.moveTo(0, 0);
        p.lineTo(Math.sin(a) * 9, -Math.cos(a) * 9);
      }
      line(p, C.text, 1.5);
    });
  }
  function hatch(clips, color, gap) {
    ctx.save();
    clips.forEach((p) => ctx.clip(p));
    const p = new Path2D();
    for (let x = -560; x < 640; x += gap) { p.moveTo(x, 560); p.lineTo(x + 560, 0); }
    line(p, color, 1);
    ctx.restore();
  }
  function polyline(points) {
    const p = new Path2D();
    points.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
    return p;
  }
  function route(points, alpha = 1) {
    faded(alpha, () => {
      const p = polyline(points);
      line(p, "rgba(79,209,197,.14)", 18);
      line(p, C.text, 1.2, [9, 6]);
    });
  }
  // u: 0(항구)~1(먼바다). 돌아오는 배는 반대쪽 차선으로 간다
  function sail(points, u, back) {
    const at = (back ? 1 - u : u) * (points.length - 1);
    const i = Math.min(points.length - 2, Math.floor(at)), k = at - i;
    const [x1, y1] = points[i], [x2, y2] = points[i + 1];
    const angle = Math.atan2(y2 - y1, x2 - x1) + (back ? Math.PI : 0);
    // 항로의 양 끝에서는 서서히 나타나고 사라진다
    faded(clamp(Math.min(u, 1 - u) * 14), () =>
      vessel(ship, mix(x1, x2, k) - Math.sin(angle) * 5, mix(y1, y2, k) + Math.cos(angle) * 5, angle, C.text));
  }
  function ships(points, t) {
    const n = small ? 2 : 4;
    for (let i = 0; i < n; i++) sail(points, (i / n + 0.08 + t / DURATION) % 1, i % 2 === 1);
  }
  function boats(list, t) {
    list.slice(0, small ? Math.ceil(list.length / 2) : list.length).forEach(([x, y], i) =>
      vessel(boat, x + Math.sin(t * TAU / DURATION + i) * 5, y + Math.sin(t * TAU / DURATION * 2 + i * 2) * 1.5, 0, C.sea));
  }

  // ── 01 용도구역이 칠해지고 겹치는 곳이 드러난다 ──────────
  function scenePlan(t) {
    ctx.save();
    ctx.clip(water, "evenodd");
    zones.forEach((z, i) => {
      const k = ramp(t, 0.2 + i * 0.55, 0.9 + i * 0.55);
      faded(k, () => {
        fill(z.path, z.key === "port" ? "rgba(157,180,192,.16)" : "rgba(79,209,197,.15)");
        if (z.key === "fish") hatch([z.path], "rgba(79,209,197,.28)", 14);
        line(z.path, z.key === "port" ? C.muted : C.sea, 1.2, [5, 4]);
      });
    });
    ctx.restore();
    boats([[312, 86], [350, 158], [412, 78], [404, 160]], t);
    turbines.forEach(([x, y], i) => turbine(x, y, t * 1.6 + i, ramp(t, 2.6 + i * 0.05, 3.1 + i * 0.05)));

    const plan = ramp(t, 3.7, 4.5), clash = ramp(t, 4.7, 5.4);
    faded(plan, () => {
      fill(CANDIDATE, "rgba(230,241,245,.1)");
      line(CANDIDATE, C.text, 1.4, [3, 4]);
      [[570, 156], [596, 172], [568, 186]].forEach(([x, y], i) => turbine(x, y, t * 1.6 + i));
    });
    faded(clash, () => {
      const beat = 0.24 + 0.1 * Math.sin((t - 4.7) * 3);
      ctx.save();
      ctx.clip(zone.fish);
      fill(CANDIDATE, `rgba(230,241,245,${beat})`);
      line(CANDIDATE, C.text, 4);
      ctx.restore();
      ctx.save();
      ctx.clip(CANDIDATE);
      line(zone.fish, C.text, 4);
      ctx.restore();
      hatch([zone.fish, CANDIDATE], "rgba(230,241,245,.55)", 9);
    });
    zones.forEach((z, i) => {
      if (!(small && z.minor)) text(z.name, z.x, z.y, { alpha: ramp(t, 0.4 + i * 0.55, 1 + i * 0.55) });
    });
    text("풍력 후보", 534, 218, { alpha: plan });
    text("이용 겹침", 492, 156, { alpha: clash, weight: 800 });
  }

  // ── 02 관측점이 유형별로 묶이고 질문에 맞는 구역이 드러난다 ──
  const GROUPS = [
    { x: 400, y: 132, name: "어업 활동", color: C.text },
    { x: 246, y: 412, name: "생태 자료", color: C.muted },
    { x: 470, y: 412, name: "바람 조건", color: C.sea },
  ];
  const POINTS = (() => {
    const next = random(7), count = [0, 0, 0], points = [];
    while (points.length < 108) {
      const x = 205 + next() * 400, y = 74 + next() * 420;
      if (x > 565 && y < 135) continue;   // 북쪽 화살표 자리
      const group = points.length % 3, n = count[group]++;
      points.push({ x, y, group, n, delay: next() * 0.6 });
    }
    return points;
  })();
  function marker(group, x, y) {   // 색을 못 가려도 모양으로 구분된다
    const p = new Path2D();
    if (group === 0) { p.moveTo(x, y - 4.4); p.lineTo(x + 4.2, y + 3.2); p.lineTo(x - 4.2, y + 3.2); p.closePath(); }
    else if (group === 1) p.rect(x - 3.1, y - 3.1, 6.2, 6.2);
    else p.arc(x, y, 3.5, 0, TAU);
    fill(p, GROUPS[group].color);
  }
  function sceneAI(t) {
    const found = ramp(t, 5.2, 6);
    faded(found, () => {
      fill(zone.energy, "rgba(79,209,197,.2)");
      line(zone.energy, "rgba(79,209,197,.18)", 12);
      line(zone.energy, C.sea, 2.2);
    });
    const list = small ? POINTS.slice(0, 54) : POINTS;
    const spread = 50 / Math.sqrt(list.length / 3);
    list.forEach((p) => {
      const g = GROUPS[p.group], k = ramp(t, 1 + p.delay, 2.6 + p.delay);
      const r = spread * Math.sqrt(p.n + 0.5), a = p.n * 2.39996;
      const drift = (1 - k) * 3;
      faded(p.group === 2 ? 1 : 1 - found * 0.6, () => marker(p.group,
        mix(p.x, g.x + Math.cos(a) * r, k) + Math.sin(t * 1.5 + p.n) * drift,
        mix(p.y, g.y + Math.sin(a) * r, k) + Math.cos(t * 1.3 + p.n) * drift));
    });
    const named = ramp(t, 3, 3.6);
    GROUPS.forEach((g, i) => {
      const dim = i === 2 ? 1 : 1 - found * 0.25;
      faded(named * dim, () => {
        const ring = new Path2D();
        ring.arc(g.x, g.y, 58, 0, TAU);
        line(ring, "rgba(157,180,192,.7)", 1, [3, 4]);
      });
      text(g.name, g.x, g.y + 74, { alpha: named * dim });
    });
    const question = "Q. 어업과 겹치지 않는 풍력 후보지는?";
    text(question.slice(0, Math.ceil(question.length * clamp((t - 3.8) / 1.1))), small ? 176 : 262, 46, { align: "left" });
    text("질문에 맞는 구역", 474, 340, { alpha: found, color: C.sea, weight: 700 });
  }

  // ── 03 항로에 풍력단지가 들어서면 배가 돌아간다 ──────────
  function sceneTwin(t) {
    const plan = ramp(t, 1.8, 2.6), bend = ramp(t, 2.6, 4), built = (i) => ramp(t, 3.9 + i * 0.12, 4.4 + i * 0.12);
    faded(1 - bend * 0.72, () => line(polyline(LANE), C.muted, 1.2, [3, 5]));
    const now = LANE.map(([x, y], i) => [mix(x, DETOUR[i][0], bend), mix(y, DETOUR[i][1], bend)]);
    route(now);
    faded(plan, () => {
      fill(FARM, "rgba(79,209,197,.16)");
      line(FARM, C.sea, 1.4, [5, 4]);
    });
    [[438, 240], [484, 247], [530, 254], [434, 280], [480, 287], [526, 294]].forEach(([x, y], i) => turbine(x, y, t * 1.8 + i, built(i)));
    boats([[330, 110], [430, 90], [250, 348], [370, 470]], t);
    ships(now, t);
    text("기존 항로", 290, 224, { color: C.muted });
    text("풍력단지", 484, 202, { alpha: plan });
    text("우회 항로", 450, 420, { alpha: ramp(t, 3.6, 4.2) });
  }

  // ── 04 세 정보층이 나뉘었다가 한 장으로 겹친다 ───────────
  const SHEET = new Path2D("M0 0H640V560H0Z");
  function sceneLayers(t) {
    const apart = ramp(t, 0.5, 1.9) * (1 - ramp(t, 4.6, 6.2));
    const layers = [
      { name: "수심", y: 440, draw() {
        lands.forEach((p) => { fill(p, C.land); line(p, C.muted, 1.4); });
        depths.forEach((p) => line(p, "#3f7f9c", 1.3));
      } },
      { name: "항로", y: 286, draw() { route(LANE); ships(LANE, t); } },
      { name: "해류", y: 132, draw() { currents(t); } },
    ];
    layers.forEach((layer) => {
      const a = mix(1, 0.68, apart), b = mix(0, 0.07, apart), c = mix(0, -0.24, apart), d = mix(1, 0.27, apart);
      const x = 320 - a * 320 - c * 280, y = mix(280, layer.y, apart) - b * 320 - d * 280;
      ctx.save();
      ctx.transform(a, b, c, d, x, y);
      faded(apart, () => { fill(SHEET, "rgba(11,36,53,.72)"); line(SHEET, C.muted, 1.6); });
      ctx.save();
      ctx.clip(SHEET);
      layer.draw();
      ctx.restore();
      ctx.restore();
      // 이름은 기울이지 않고 각 층의 왼쪽 아래에 적는다
      text(layer.name, a * 78 + c * 500 + x, b * 78 + d * 500 + y, { alpha: apart });
    });
    text("한 장으로 겹친 해도", 420, 66, { alpha: ramp(t, 6.1, 6.7) });
  }
  function currents(t) {
    const step = small ? 78 : 56;
    for (let y = 60; y < 540; y += step) {
      for (let x = 215; x < 620; x += step) {
        const angle = -1.1 + Math.sin(y / 120) * 0.45 + Math.cos(x / 150) * 0.4;
        const phase = (t / 2 + ((x * 7 + y * 3) % 100) / 100) % 1;
        faded(Math.sin(phase * Math.PI) * 0.9, () => {
          ctx.translate(x + Math.cos(angle) * (phase - 0.5) * 26, y + Math.sin(angle) * (phase - 0.5) * 26);
          ctx.rotate(angle);
          line(new Path2D("M-11 0H11M6 -4L11 0L6 4"), C.sea, 1.5);
        });
      }
    }
  }

  // ── 화면 갱신 ─────────────────────────────────────────
  const scenes = { msp: scenePlan, "marine-ai": sceneAI, "digital-twin": sceneTwin, s100: sceneLayers };
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  let current = 0, time = 0, last = 0, frame = 0;
  let auto = true, paused = false, inView = true;

  function draw() {
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const width = stage.clientWidth, height = stage.clientHeight;
    if (!width) return;
    const w = Math.round(width * ratio), h = Math.round(height * ratio);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    scale = width / 640;
    small = width < 480;
    ctx.setTransform(w / 640, 0, 0, h / 560, 0, 0);
    ctx.clearRect(0, 0, 640, 560);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.globalAlpha = calm.matches ? 1 : ramp(time, -0.1, 0.4);
    scenes[tabs[current].dataset.scene](calm.matches ? STILL : time);
    ctx.globalAlpha = 1;
  }

  function tick(now) {
    time += Math.min(0.1, (now - last) / 1000);   // 잠시 멈췄다 와도 건너뛰지 않는다
    last = now;
    if (time >= DURATION) {
      time -= DURATION;
      if (auto) show((current + 1) % tabs.length);
    }
    draw();
    frame = requestAnimationFrame(tick);
  }

  function update() {
    const run = !paused && !calm.matches && inView && !document.hidden;
    if (run && !frame) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    } else if (!run && frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
    stage.dataset.state = run ? "running" : "stopped";
    button.hidden = calm.matches;
    button.setAttribute("aria-label", paused ? "도면 재생" : "도면 일시정지");
    button.classList.toggle("is-paused", paused);
    if (!run) draw();
  }

  function show(index) {
    current = index;
    const tab = tabs[index];
    tabs.forEach((other, i) => {
      other.setAttribute("aria-selected", String(i === index));
      other.tabIndex = i === index ? 0 : -1;
    });
    stage.dataset.scene = tab.dataset.scene;
    stage.setAttribute("aria-labelledby", tab.id);
    canvas.setAttribute("aria-label", tab.dataset.alt);
    note.textContent = tab.dataset.note;
  }

  // 직접 고르면 자동 전환을 멈추고 그 장면만 되풀이한다
  function choose(index) {
    auto = false;
    time = paused ? STILL : 0;
    show(index);
    draw();
  }

  tabs.forEach((tab, i) => {
    tab.addEventListener("click", () => choose(i));
    tab.addEventListener("keydown", (event) => {
      const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      const target = (next + tabs.length) % tabs.length;
      choose(target);
      tabs[target].focus();
    });
  });
  button.addEventListener("click", () => { paused = !paused; update(); });
  document.addEventListener("visibilitychange", update);
  calm.addEventListener("change", update);
  new IntersectionObserver((entries) => {
    inView = entries[entries.length - 1].isIntersecting;
    update();
  }).observe(stage);
  new ResizeObserver(draw).observe(stage);

  svg.setAttribute("aria-hidden", "true");
  stage.classList.add("is-live");
  stage.setAttribute("role", "tabpanel");
  canvas.hidden = false;
  controls.hidden = false;
  show(0);
  update();
  // 글꼴은 쓰는 글자만 나눠 받으므로 도면 글자를 미리 불러온 뒤 다시 그린다
  const words = zones.map((z) => z.name).join("") + GROUPS.map((g) => g.name).join("")
    + "풍력 후보이용 겹침Q. 어업과 겹치지 않는 풍력 후보지는?질문에 맞는 구역기존 우회 항로단지수심해류한 장으로 겹친 해도";
  if (document.fonts) document.fonts.load('600 14px "Pretendard Variable"', words).then(draw, () => {});
})();
