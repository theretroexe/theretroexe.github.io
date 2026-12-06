const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
const root = document.documentElement;

// colour themes, switched from the terminal and remembered per browser
const themes = {
  poster: { vars: { '--ink': '#000', '--paper': '#fff', '--grey': '#8a8a8a', '--rule': '#2b2b2b', '--red': '#c0101c', '--red-text': '#ec3a44' }, wave: { base: [0, 0, 0], line: [1, 1, 1] } },
  pool:   { vars: { '--ink': '#0e151b', '--paper': '#e9ecea', '--grey': '#8d9796', '--rule': '#2a2e3d', '--red': '#d23a2a', '--red-text': '#ef5a4b' }, wave: { base: [.055, .082, .106], line: [.75, .77, .76] } },
  brass:  { vars: { '--ink': '#13151b', '--paper': '#e6e1d6', '--grey': '#9c9a92', '--rule': '#2c303a', '--red': '#b08d57', '--red-text': '#c9a36a' }, wave: { base: [.075, .082, .106], line: [.69, .55, .34] } }
};
let waveColor = themes.poster.wave;
const setTheme = name => {
  const t = themes[name]; if (!t) return false;
  Object.entries(t.vars).forEach(([k, v]) => root.style.setProperty(k, v));
  waveColor = t.wave;
  try { localStorage.setItem('theme', name); } catch {}
  return true;
};
try { const saved = localStorage.getItem('theme'); if (saved && saved !== 'poster') setTheme(saved); } catch {}

// black and white water caustics with film grain (raw WebGL); the cursor sends a soft ripple through them
let draw = () => {};
(() => {
  const cv = document.getElementById('waves');
  const gl = cv.getContext('webgl', { antialias: false, alpha: false });
  if (!gl) { cv.remove(); return; }
  // caustics as the edges of a warped, drifting cell network (F2 - F1 Voronoi), so nothing tiles or snaps
  const fs = `precision highp float;uniform vec2 r;uniform float t;uniform vec3 m;uniform vec3 base;uniform vec3 line;
  float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
  vec2 h2(vec2 p){return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453);}
  float edge(vec2 x,float tt){vec2 n=floor(x),f=fract(x);float f1=8.,f2=8.;
    for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 g=vec2(float(i),float(j));vec2 o=h2(n+g);
      o=.5+.45*sin(tt+6.2831*o);float dd=length(g+o-f);
      if(dd<f1){f2=f1;f1=dd;}else if(dd<f2)f2=dd;}
    return f2-f1;}
  void main(){vec2 uv=gl_FragCoord.xy/r.y;vec2 rel=uv-m.xy/r.y;float d=length(rel);
  // smooth lens push around the eased cursor; m.z eases 0..1, so it never jumps
  vec2 push=rel/max(d,.001)*m.z*exp(-d*d*10.)*(.045+.015*sin(d*24.-t*3.));
  vec2 x=(uv+push)*4.2;
  x+=.3*vec2(sin(x.y*1.3+t*.35)+sin(x.y*.7-t*.2),sin(x.x*1.1-t*.3)+sin(x.x*.6+t*.25));
  x+=.09*vec2(sin(x.y*5.1-t*.6),sin(x.x*4.7+t*.5));
  float e1=edge(x,t*.45),e2=edge(x*1.7+7.3,t*.6);
  // thin bright core that feathers out exponentially, plus a faint second network
  float v=.75*exp(-e1*34.)+.25*exp(-e1*9.)+.12*exp(-e2*14.);
  v*=.45+.4*sin(x.x*1.3+x.y*1.9+t*.4)*sin(x.x*.7-x.y*1.1-t*.3)+.2;
  v=min(v,1.);float lift=.11;
  float g=(h(floor(gl_FragCoord.xy))-.5)*.035;
  gl_FragColor=vec4(base+line*(v*lift+g),1.);}`;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}'));
  gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { cv.remove(); return; }
  gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const u = n => gl.getUniformLocation(pr, n), uR = u('r'), uT = u('t'), uM = u('m'), uB = u('base'), uL = u('line');
  const scale = .7; // ponytail: below full res to stay cheap; raise if it looks soft on big screens
  const size = () => { cv.width = innerWidth * scale; cv.height = innerHeight * scale; gl.viewport(0, 0, cv.width, cv.height); gl.uniform2f(uR, cv.width, cv.height); };
  // cursor: target position and strength; the shader gets eased values so nothing snaps
  const t0 = performance.now(); let tx = 0, ty = 0, cx = 0, cy = 0, pull = 0, pullTarget = 0, raf = 0;
  if (fine) addEventListener('pointermove', e => {
    tx = e.clientX * scale; ty = (innerHeight - e.clientY) * scale;
    if (!pull) { cx = tx; cy = ty; }
    pullTarget = 1;
  }, { passive: true });
  draw = () => {
    const t = still ? 20 : (performance.now() - t0) / 1000;
    cx += (tx - cx) * .07; cy += (ty - cy) * .07;
    pull += (pullTarget - pull) * .04; pullTarget *= .985;
    gl.uniform1f(uT, t); gl.uniform3f(uM, cx, cy, still ? 0 : pull);
    gl.uniform3f(uB, ...waveColor.base); gl.uniform3f(uL, ...waveColor.line);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (!still) raf = requestAnimationFrame(draw);
  };
  size(); addEventListener('resize', () => { size(); if (still) draw(); });
  document.addEventListener('visibilitychange', () => { cancelAnimationFrame(raf); if (!document.hidden) draw(); });
  draw();
})();

// copy email
document.querySelectorAll('[data-copy]').forEach(b => b.addEventListener('click', async () => {
  const label = b.textContent;
  try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'Copied'; }
  catch { b.textContent = b.dataset.copy; }
  setTimeout(() => b.textContent = label, 2000);
}));

// videos: posters load when near the screen, clips play only while on screen
const videos = document.querySelectorAll('video[data-poster]');
const near = new IntersectionObserver(es => es.forEach(e => {
  if (!e.isIntersecting) return;
  e.target.poster = e.target.dataset.poster; near.unobserve(e.target);
}), { rootMargin: '800px 0px' });
const onScreen = new IntersectionObserver(es => es.forEach(e => e.isIntersecting ? e.target.play().catch(() => {}) : e.target.pause()), { threshold: .25 });
videos.forEach(v => { near.observe(v); still ? (v.controls = true) : onScreen.observe(v); });

// headings decode once when they first enter; the real text stays in aria-label
const glyphs = '!<>-_\\/[]{}=+*^?#';
const decode = el => {
  const text = el.textContent; el.setAttribute('aria-label', text);
  let f = 0; const total = 22;
  const tick = () => {
    el.textContent = [...text].map((ch, i) => ch === ' ' || f / total > i / text.length ? ch : glyphs[(Math.random() * glyphs.length) | 0]).join('');
    if (++f <= total) requestAnimationFrame(tick); else el.textContent = text;
  };
  tick();
};
if (!still) {
  const dio = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { decode(e.target); dio.unobserve(e.target); } }), { threshold: .4 });
  document.querySelectorAll('[data-decode]').forEach(h => dio.observe(h));
}

// magnetic buttons, measured on enter so scrolling never breaks the pull
if (fine && !still) document.querySelectorAll('.mag').forEach(b => {
  let r;
  b.addEventListener('pointerenter', () => r = b.getBoundingClientRect());
  b.addEventListener('pointermove', e => { if (!r) return; const x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2; b.style.transform = `translate(${x * .25}px, ${y * .35}px)`; });
  b.addEventListener('pointerleave', () => b.style.transform = '');
});

// hidden terminal: press ` or use the footer button
const term = document.querySelector('.term'), out = term.querySelector('.out'), input = term.querySelector('input');
const opener = document.getElementById('open-term');
const print = (s, cls) => { const d = document.createElement('div'); if (cls) d.className = cls; d.textContent = s; out.append(d); out.scrollTop = out.scrollHeight; };
const claw = ['   ___________', '  |  NEMA17   |', '  |___________|', '   /\\       /\\', '  /  \\     /  \\', ' |    |   |    |', '  \\  /     \\  /', '   \\/  ###  \\/'];
const cmds = {
  help: () => print('help, grab, theme [poster|pool|brass], email, whoami, clear, exit'),
  grab: async () => { for (const l of claw) { print(l, 'r'); if (!still) await new Promise(r => setTimeout(r, 60)); } print('GRAB_STATE: closed. Object held.'); },
  theme: a => { if (!setTheme(a)) return print('themes: poster, pool, brass'); if (still) draw(); print('theme set to ' + a); },
  email: () => { print('n.sakibmahmood@gmail.com'); location.href = 'mailto:n.sakibmahmood@gmail.com'; },
  whoami: () => print('Nazmus Sakib Mahmood. Mostly mechanical.'),
  clear: () => { out.textContent = ''; },
  exit: () => closeTerm()
};
const hist = []; let hi = 0;
const openTerm = () => { term.hidden = false; opener.setAttribute('aria-expanded', 'true'); if (!out.childElementCount) print("Type 'help'."); input.focus(); };
const closeTerm = () => { term.hidden = true; opener.setAttribute('aria-expanded', 'false'); opener.focus(); };
opener.addEventListener('click', openTerm);
document.getElementById('close-term').addEventListener('click', closeTerm);
addEventListener('keydown', e => {
  if (e.key === '`' && term.hidden && !/input|textarea/i.test(document.activeElement.tagName)) { e.preventDefault(); openTerm(); }
  else if (e.key === 'Escape' && !term.hidden) closeTerm();
});
input.addEventListener('keydown', e => {
  if (e.key === 'ArrowUp' && hist.length) { hi = Math.max(0, hi - 1); input.value = hist[hi]; e.preventDefault(); }
  if (e.key === 'ArrowDown') { hi = Math.min(hist.length, hi + 1); input.value = hist[hi] || ''; e.preventDefault(); }
  if (e.key === 'Tab' && input.value) { const m = Object.keys(cmds).find(c => c.startsWith(input.value)); if (m) { input.value = m; e.preventDefault(); } }
});
term.querySelector('form').addEventListener('submit', e => {
  e.preventDefault();
  const [c, ...args] = input.value.trim().split(/\s+/); if (!c) return;
  hist.push(input.value); hi = hist.length; print('> ' + input.value); input.value = '';
  (cmds[c.toLowerCase()] || (() => print(c + ": not found. Try 'help'.")))(args[0]);
});
