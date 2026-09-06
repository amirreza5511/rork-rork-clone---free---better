import type { Template } from "./types";

/** Shared dark base style injected into every template app. */
const baseCss = `
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: system-ui, -apple-system, sans-serif; background: #07080f; color: #e7ecf5; min-height: 100vh; }
  button { cursor: pointer; font-family: inherit; }
  input, select { font-family: inherit; }
`;

export const BLANK_APP_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>New App</title>
<style>
${baseCss}
  .wrap { min-height: 100vh; display: flex; align-items: center; justify-content: center; flex-direction: column; gap: 16px; text-align: center; padding: 24px; }
  .orb { width: 72px; height: 72px; border-radius: 50%; background: radial-gradient(circle at 35% 35%, #22d3ee, #8b5cf6 70%, transparent); box-shadow: 0 0 42px #22d3ee66; animation: spin 6s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  h1 { font-size: 22px; } p { color: #8b93ad; max-width: 340px; line-height: 1.6; }
</style>
</head>
<body>
  <div class="wrap">
    <div class="orb"></div>
    <h1>Your app starts here</h1>
    <p>Describe what you want in the chat panel and AUN Deep Mind will build it for you.</p>
  </div>
</body>
</html>`;

const todoHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Todo</title>
<style>
${baseCss}
  .app { max-width: 480px; margin: 0 auto; padding: 32px 20px; }
  h1 { font-size: 26px; margin-bottom: 4px; } .sub { color: #8b93ad; font-size: 14px; margin-bottom: 24px; }
  form { display: flex; gap: 8px; margin-bottom: 20px; }
  input { flex: 1; background: #10131f; border: 1px solid #232842; color: #e7ecf5; padding: 12px 14px; border-radius: 12px; font-size: 15px; outline: none; }
  input:focus { border-color: #22d3ee; }
  .add { background: linear-gradient(135deg, #22d3ee, #8b5cf6); border: none; color: #04121a; font-weight: 700; padding: 0 18px; border-radius: 12px; font-size: 15px; }
  .item { display: flex; align-items: center; gap: 12px; background: #10131f; border: 1px solid #1b2036; padding: 13px 14px; border-radius: 12px; margin-bottom: 8px; }
  .item.done span { text-decoration: line-through; color: #8b93ad; }
  .check { width: 22px; height: 22px; border-radius: 7px; border: 2px solid #2c3350; background: transparent; flex-shrink: 0; }
  .item.done .check { background: #22d3ee; border-color: #22d3ee; }
  .item span { flex: 1; font-size: 15px; }
  .del { background: none; border: none; color: #545c78; font-size: 17px; }
  .empty { text-align: center; color: #545c78; padding: 32px 0; font-size: 14px; }
</style>
</head>
<body>
<div class="app">
  <h1>✅ My Tasks</h1><div class="sub">Stay on top of your day</div>
  <form id="f"><input id="inp" placeholder="Add a task..." autocomplete="off" /><button class="add">Add</button></form>
  <div id="list"></div>
</div>
<script>
let todos = JSON.parse(localStorage.getItem('todos') || '[]');
const list = document.getElementById('list');
function save() { localStorage.setItem('todos', JSON.stringify(todos)); }
function render() {
  list.innerHTML = todos.length ? '' : '<div class="empty">No tasks yet — add one above</div>';
  todos.forEach((t, i) => {
    const d = document.createElement('div');
    d.className = 'item' + (t.done ? ' done' : '');
    d.innerHTML = '<button class="check"></button><span></span><button class="del">✕</button>';
    d.querySelector('span').textContent = t.text;
    d.querySelector('.check').onclick = () => { todos[i].done = !todos[i].done; save(); render(); };
    d.querySelector('.del').onclick = () => { todos.splice(i, 1); save(); render(); };
    list.appendChild(d);
  });
}
document.getElementById('f').onsubmit = (e) => {
  e.preventDefault();
  const v = document.getElementById('inp').value.trim();
  if (!v) return;
  todos.unshift({ text: v, done: false }); save(); render();
  document.getElementById('inp').value = '';
};
render();
</script>
</body>
</html>`;

const calculatorHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Calculator</title>
<style>
${baseCss}
  body { display: flex; align-items: center; justify-content: center; min-height: 100vh; }
  .calc { width: 320px; background: #0c0f1a; border: 1px solid #1b2036; border-radius: 24px; padding: 20px; box-shadow: 0 24px 64px #00000088; }
  .screen { text-align: right; font-size: 40px; font-weight: 300; padding: 24px 8px; min-height: 100px; word-break: break-all; }
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
  button { height: 62px; border-radius: 16px; border: none; font-size: 20px; background: #171b2c; color: #e7ecf5; transition: transform 0.06s; }
  button:active { transform: scale(0.94); }
  .op { background: #22d3ee22; color: #22d3ee; }
  .eq { background: linear-gradient(135deg, #22d3ee, #8b5cf6); color: #04121a; font-weight: 700; }
  .fn { color: #8b93ad; }
</style>
</head>
<body>
<div class="calc">
  <div class="screen" id="scr">0</div>
  <div class="grid" id="g"></div>
</div>
<script>
const keys = ['C','⌫','%','÷','7','8','9','×','4','5','6','−','1','2','3','+','0','.','±','='];
let expr = '';
const scr = document.getElementById('scr');
const g = document.getElementById('g');
keys.forEach(k => {
  const b = document.createElement('button');
  b.textContent = k;
  if ('÷×−+%'.includes(k)) b.className = 'op';
  else if (k === '=') b.className = 'eq';
  else if ('C⌫±'.includes(k)) b.className = 'fn';
  b.onclick = () => press(k);
  g.appendChild(b);
});
function press(k) {
  if (k === 'C') expr = '';
  else if (k === '⌫') expr = expr.slice(0, -1);
  else if (k === '=') {
    try {
      const js = expr.replace(/÷/g, '/').replace(/×/g, '*').replace(/−/g, '-').replace(/%/g, '/100');
      const r = Function('"use strict";return (' + js + ')')();
      expr = String(Math.round(r * 1e10) / 1e10);
    } catch { expr = 'Error'; }
  } else if (k === '±') expr = expr.startsWith('-') ? expr.slice(1) : '-' + expr;
  else expr += k;
  scr.textContent = expr || '0';
}
</script>
</body>
</html>`;

const quizHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Quiz</title>
<style>
${baseCss}
  .app { max-width: 460px; margin: 0 auto; padding: 40px 20px; }
  .badge { color: #22d3ee; font-size: 13px; font-weight: 600; letter-spacing: 2px; text-transform: uppercase; }
  h1 { font-size: 24px; margin: 8px 0 28px; }
  .q { background: #10131f; border: 1px solid #1b2036; border-radius: 18px; padding: 24px; margin-bottom: 16px; font-size: 18px; line-height: 1.5; }
  .opt { display: block; width: 100%; text-align: left; background: #171b2c; border: 1px solid #232842; color: #e7ecf5; padding: 14px 16px; border-radius: 12px; margin-bottom: 10px; font-size: 15px; transition: all 0.15s; }
  .opt:hover { border-color: #22d3ee; }
  .opt.right { background: #0d3321; border-color: #22c55e; }
  .opt.wrong { background: #33111a; border-color: #ef4444; }
  .bar { height: 6px; background: #171b2c; border-radius: 4px; margin-bottom: 24px; overflow: hidden; }
  .fill { height: 100%; background: linear-gradient(90deg, #22d3ee, #8b5cf6); transition: width 0.3s; }
  .result { text-align: center; padding: 48px 0; }
  .score { font-size: 56px; font-weight: 800; background: linear-gradient(135deg, #22d3ee, #8b5cf6); -webkit-background-clip: text; background-clip: text; color: transparent; }
  .again { margin-top: 24px; background: linear-gradient(135deg, #22d3ee, #8b5cf6); border: none; color: #04121a; font-weight: 700; padding: 14px 32px; border-radius: 14px; font-size: 16px; }
</style>
</head>
<body>
<div class="app" id="app"></div>
<script>
const QS = [
  { q: 'Which planet is known as the Red Planet?', o: ['Venus', 'Mars', 'Jupiter', 'Mercury'], a: 1 },
  { q: 'What does AI stand for?', o: ['Auto Input', 'Applied Internet', 'Artificial Intelligence', 'Analog Interface'], a: 2 },
  { q: 'How many continents are there on Earth?', o: ['5', '6', '7', '8'], a: 2 },
  { q: 'Which language runs in every web browser?', o: ['Python', 'C++', 'Java', 'JavaScript'], a: 3 },
  { q: 'What is the largest ocean?', o: ['Atlantic', 'Pacific', 'Indian', 'Arctic'], a: 1 },
];
let i = 0, score = 0, locked = false;
const app = document.getElementById('app');
function render() {
  if (i >= QS.length) {
    app.innerHTML = '<div class="result"><div class="badge">Quiz complete</div><div class="score">' + score + '/' + QS.length + '</div><button class="again" onclick="restart()">Play again</button></div>';
    return;
  }
  const cur = QS[i];
  app.innerHTML = '<div class="badge">Question ' + (i + 1) + ' of ' + QS.length + '</div><h1>Brain Sprint ⚡</h1><div class="bar"><div class="fill" style="width:' + (i / QS.length * 100) + '%"></div></div><div class="q">' + cur.q + '</div>' +
    cur.o.map((o, j) => '<button class="opt" data-j="' + j + '">' + o + '</button>').join('');
  document.querySelectorAll('.opt').forEach(b => b.onclick = () => pick(+b.dataset.j, b));
}
function pick(j, btn) {
  if (locked) return; locked = true;
  const cur = QS[i];
  if (j === cur.a) { btn.classList.add('right'); score++; }
  else { btn.classList.add('wrong'); document.querySelectorAll('.opt')[cur.a].classList.add('right'); }
  setTimeout(() => { i++; locked = false; render(); }, 900);
}
function restart() { i = 0; score = 0; render(); }
render();
</script>
</body>
</html>`;

const habitHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Habits</title>
<style>
${baseCss}
  .app { max-width: 460px; margin: 0 auto; padding: 32px 20px; }
  h1 { font-size: 24px; } .sub { color: #8b93ad; font-size: 14px; margin: 4px 0 24px; }
  .habit { background: #10131f; border: 1px solid #1b2036; border-radius: 16px; padding: 16px; margin-bottom: 12px; }
  .top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
  .name { font-size: 16px; font-weight: 600; }
  .streak { color: #f59e0b; font-size: 13px; font-weight: 600; }
  .days { display: flex; gap: 6px; }
  .day { flex: 1; aspect-ratio: 1; border-radius: 8px; background: #171b2c; border: 1px solid #232842; display: flex; align-items: center; justify-content: center; font-size: 11px; color: #545c78; transition: all 0.15s; cursor: pointer; }
  .day.on { background: linear-gradient(135deg, #22d3ee, #8b5cf6); color: #04121a; font-weight: 700; border-color: transparent; }
  form { display: flex; gap: 8px; margin-top: 20px; }
  input { flex: 1; background: #10131f; border: 1px solid #232842; color: #e7ecf5; padding: 12px 14px; border-radius: 12px; outline: none; }
  input:focus { border-color: #22d3ee; }
  .add { background: linear-gradient(135deg, #22d3ee, #8b5cf6); border: none; color: #04121a; font-weight: 700; padding: 0 18px; border-radius: 12px; }
  .del { background: none; border: none; color: #545c78; }
</style>
</head>
<body>
<div class="app">
  <h1>🔥 Habit Tracker</h1><div class="sub">Tap a day to mark it done</div>
  <div id="list"></div>
  <form id="f"><input id="inp" placeholder="New habit..." autocomplete="off" /><button class="add">Add</button></form>
</div>
<script>
const DAYS = ['M','T','W','T','F','S','S'];
let habits = JSON.parse(localStorage.getItem('habits') || 'null') || [
  { name: 'Drink water', days: [true,true,false,false,false,false,false] },
  { name: 'Read 10 pages', days: [true,false,true,false,false,false,false] },
];
const list = document.getElementById('list');
function save() { localStorage.setItem('habits', JSON.stringify(habits)); }
function render() {
  list.innerHTML = '';
  habits.forEach((h, i) => {
    const streak = h.days.filter(Boolean).length;
    const el = document.createElement('div');
    el.className = 'habit';
    el.innerHTML = '<div class="top"><span class="name"></span><span><span class="streak">🔥 ' + streak + '/7</span> <button class="del">✕</button></span></div><div class="days">' +
      DAYS.map((d, j) => '<div class="day' + (h.days[j] ? ' on' : '') + '" data-j="' + j + '">' + d + '</div>').join('') + '</div>';
    el.querySelector('.name').textContent = h.name;
    el.querySelector('.del').onclick = () => { habits.splice(i, 1); save(); render(); };
    el.querySelectorAll('.day').forEach(dEl => dEl.onclick = () => { h.days[+dEl.dataset.j] = !h.days[+dEl.dataset.j]; save(); render(); });
    list.appendChild(el);
  });
}
document.getElementById('f').onsubmit = (e) => {
  e.preventDefault();
  const v = document.getElementById('inp').value.trim();
  if (!v) return;
  habits.push({ name: v, days: [false,false,false,false,false,false,false] }); save(); render();
  document.getElementById('inp').value = '';
};
render();
</script>
</body>
</html>`;

const shopHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Shop</title>
<style>
${baseCss}
  .app { max-width: 520px; margin: 0 auto; padding: 28px 20px 100px; }
  .head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 24px; }
  h1 { font-size: 22px; }
  .cartBtn { position: relative; background: #171b2c; border: 1px solid #232842; border-radius: 12px; padding: 10px 14px; color: #e7ecf5; font-size: 18px; }
  .count { position: absolute; top: -6px; right: -6px; background: #22d3ee; color: #04121a; font-size: 11px; font-weight: 800; border-radius: 999px; padding: 2px 6px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
  .card { background: #10131f; border: 1px solid #1b2036; border-radius: 16px; overflow: hidden; }
  .thumb { height: 110px; display: flex; align-items: center; justify-content: center; font-size: 44px; background: linear-gradient(135deg, #171b2c, #0c0f1a); }
  .body { padding: 12px; }
  .pname { font-size: 14px; font-weight: 600; margin-bottom: 4px; }
  .price { color: #22d3ee; font-weight: 700; font-size: 15px; margin-bottom: 10px; }
  .buy { width: 100%; background: #22d3ee18; color: #22d3ee; border: 1px solid #22d3ee44; padding: 9px; border-radius: 10px; font-weight: 600; font-size: 13px; }
  .buy:active { transform: scale(0.97); }
  .drawer { position: fixed; bottom: 0; left: 0; right: 0; background: #0c0f1a; border-top: 1px solid #232842; padding: 16px 20px; transform: translateY(110%); transition: transform 0.25s; }
  .drawer.open { transform: none; }
  .row { display: flex; justify-content: space-between; font-size: 14px; padding: 6px 0; color: #b9c0d4; }
  .total { display: flex; justify-content: space-between; font-weight: 800; font-size: 17px; padding-top: 10px; border-top: 1px solid #232842; margin-top: 8px; }
</style>
</head>
<body>
<div class="app">
  <div class="head"><h1>🛍️ Neon Store</h1><button class="cartBtn" id="cb">🛒<span class="count" id="cnt">0</span></button></div>
  <div class="grid" id="grid"></div>
</div>
<div class="drawer" id="drawer"><div id="items"></div><div class="total"><span>Total</span><span id="tot">$0</span></div></div>
<script>
const PRODUCTS = [
  { name: 'Neon Sneakers', price: 89, icon: '👟' },
  { name: 'Cyber Headset', price: 129, icon: '🎧' },
  { name: 'Holo Watch', price: 199, icon: '⌚' },
  { name: 'Pulse Keyboard', price: 74, icon: '⌨️' },
  { name: 'Drift Drone', price: 249, icon: '🚁' },
  { name: 'Glow Bottle', price: 25, icon: '🧴' },
];
let cart = [];
const grid = document.getElementById('grid');
PRODUCTS.forEach((p, i) => {
  const c = document.createElement('div');
  c.className = 'card';
  c.innerHTML = '<div class="thumb">' + p.icon + '</div><div class="body"><div class="pname">' + p.name + '</div><div class="price">$' + p.price + '</div><button class="buy">Add to cart</button></div>';
  c.querySelector('.buy').onclick = () => { cart.push(p); update(); };
  grid.appendChild(c);
});
document.getElementById('cb').onclick = () => document.getElementById('drawer').classList.toggle('open');
function update() {
  document.getElementById('cnt').textContent = cart.length;
  const items = document.getElementById('items');
  items.innerHTML = cart.length ? '' : '<div class="row">Cart is empty</div>';
  const tally = {};
  cart.forEach(p => { tally[p.name] = (tally[p.name] || 0) + 1; });
  Object.entries(tally).forEach(([name, n]) => {
    const p = PRODUCTS.find(x => x.name === name);
    items.innerHTML += '<div class="row"><span>' + name + ' × ' + n + '</span><span>$' + p.price * n + '</span></div>';
  });
  document.getElementById('tot').textContent = '$' + cart.reduce((s, p) => s + p.price, 0);
}
update();
</script>
</body>
</html>`;

const landingHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Nova</title>
<style>
${baseCss}
  .hero { min-height: 100vh; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 32px 20px; background: radial-gradient(800px 400px at 50% 0%, #8b5cf618, transparent), radial-gradient(600px 300px at 80% 100%, #22d3ee12, transparent); }
  .pill { border: 1px solid #22d3ee44; color: #22d3ee; font-size: 12px; font-weight: 600; letter-spacing: 1px; padding: 6px 14px; border-radius: 999px; margin-bottom: 20px; }
  h1 { font-size: clamp(34px, 7vw, 58px); line-height: 1.1; max-width: 640px; }
  .grad { background: linear-gradient(90deg, #22d3ee, #8b5cf6); -webkit-background-clip: text; background-clip: text; color: transparent; }
  p.lead { color: #8b93ad; font-size: 17px; max-width: 460px; margin: 18px 0 30px; line-height: 1.6; }
  .cta { display: flex; gap: 12px; flex-wrap: wrap; justify-content: center; }
  .primary { background: linear-gradient(135deg, #22d3ee, #8b5cf6); color: #04121a; font-weight: 700; border: none; padding: 15px 30px; border-radius: 14px; font-size: 16px; }
  .ghost { background: transparent; border: 1px solid #2c3350; color: #e7ecf5; padding: 15px 30px; border-radius: 14px; font-size: 16px; }
  .features { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; max-width: 900px; margin: 0 auto; padding: 40px 20px 80px; }
  .feat { background: #10131f; border: 1px solid #1b2036; border-radius: 18px; padding: 24px; text-align: left; }
  .feat .ic { font-size: 28px; margin-bottom: 12px; }
  .feat h3 { font-size: 16px; margin-bottom: 6px; }
  .feat p { color: #8b93ad; font-size: 14px; line-height: 1.5; }
</style>
</head>
<body>
<section class="hero">
  <div class="pill">✦ LAUNCHING SOON</div>
  <h1>Ship your ideas at the <span class="grad">speed of thought</span></h1>
  <p class="lead">Nova is the workspace where ambitious teams plan, build, and launch — all in one beautiful place.</p>
  <div class="cta"><button class="primary" onclick="alert('Welcome aboard! 🚀')">Get early access</button><button class="ghost">Watch demo</button></div>
</section>
<section class="features">
  <div class="feat"><div class="ic">⚡</div><h3>Instant sync</h3><p>Every change lands on every device in milliseconds.</p></div>
  <div class="feat"><div class="ic">🧠</div><h3>AI native</h3><p>Draft, summarize, and automate with built-in intelligence.</p></div>
  <div class="feat"><div class="ic">🔒</div><h3>Private by design</h3><p>End-to-end encryption on everything you create.</p></div>
</section>
</body>
</html>`;

export const TEMPLATES: Template[] = [
  {
    id: "todo",
    name: "To-Do List",
    tagline: "Tasks with local persistence",
    emoji: "✅",
    gradient: "from-cyan-500/20 to-emerald-500/10",
    html: todoHtml,
  },
  {
    id: "calculator",
    name: "Calculator",
    tagline: "Sleek neon calculator",
    emoji: "🧮",
    gradient: "from-violet-500/20 to-fuchsia-500/10",
    html: calculatorHtml,
  },
  {
    id: "quiz",
    name: "Quiz Game",
    tagline: "5-question brain sprint",
    emoji: "🧠",
    gradient: "from-amber-500/20 to-orange-500/10",
    html: quizHtml,
  },
  {
    id: "habit",
    name: "Habit Tracker",
    tagline: "Weekly streaks that stick",
    emoji: "🔥",
    gradient: "from-rose-500/20 to-red-500/10",
    html: habitHtml,
  },
  {
    id: "shop",
    name: "Shop",
    tagline: "Product grid with cart",
    emoji: "🛍️",
    gradient: "from-sky-500/20 to-indigo-500/10",
    html: shopHtml,
  },
  {
    id: "landing",
    name: "Landing Page",
    tagline: "Startup hero + features",
    emoji: "🚀",
    gradient: "from-teal-500/20 to-cyan-500/10",
    html: landingHtml,
  },
];

export function getTemplate(id: string): Template | undefined {
  return TEMPLATES.find((t) => t.id === id);
}
