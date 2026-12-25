// Two or more looks of one thing: a small switch at the bottom of the window. It remembers what was chosen. tint: a class with the colours of the thing, see style.css
export function createSwitch(key, names, pick, tint = '') {
  const box = document.createElement('div'); box.className = `switch ${tint}`; box.setAttribute('role', 'radiogroup'); box.setAttribute('aria-label', 'Art style'); box.style.setProperty('--n', names.length);
  let value = 0; try { value = Math.min(names.length - 1, Math.max(0, +localStorage.getItem(key) || 0)); } catch { /* private window */ }
  const show = (n) => { value = n; box.style.setProperty('--at', n); buttons.forEach((b, i) => { b.setAttribute('aria-checked', i === n); b.tabIndex = i === n ? 0 : -1; }); };
  const choose = (n) => { if (n === value) return; show(n); pick(n); try { localStorage.setItem(key, n); } catch { /* private window */ } };
  const buttons = names.map((name, i) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = name; b.setAttribute('role', 'radio'); b.addEventListener('click', () => choose(i)); box.append(b); return b; });
  box.addEventListener('keydown', (e) => { const d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation(); choose((value + d + names.length) % names.length); buttons[value].focus(); });
  show(value); document.body.append(box); return { get value() { return value; }, show, remove: () => box.remove() };
}

// The colours to choose from, as squares. themes: [{ name, dot }]
export function createDots(key, themes, pick) {
  const box = document.createElement('div'); box.className = 'dots'; box.setAttribute('role', 'radiogroup'); box.setAttribute('aria-label', 'Colour (T)');
  let value = 0; try { value = Math.min(themes.length - 1, Math.max(0, +localStorage.getItem(key) || 0)); } catch { /* private window */ }
  const show = (n) => { value = n; buttons.forEach((b, i) => { b.setAttribute('aria-checked', i === n); b.tabIndex = i === n ? 0 : -1; }); }, choose = (n) => { if (n === value) return; show(n); pick(n); try { localStorage.setItem(key, n); } catch { /* private window */ } }, next = (d = 1) => choose((value + d + themes.length) % themes.length);
  const buttons = themes.map((t, i) => { const b = document.createElement('button'); b.type = 'button'; b.title = `${t.name} (T)`; b.setAttribute('aria-label', t.name); b.setAttribute('role', 'radio'); b.style.setProperty('--dot', t.dot); b.addEventListener('click', () => choose(i)); box.append(b); return b; });
  box.addEventListener('keydown', (e) => { const d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation(); next(d); buttons[value].focus(); });
  show(value); document.body.append(box); return { get value() { return value; }, show, next, remove: () => box.remove() };
}

// The bar in the upper left corner, built like the switch at the bottom: the first button puts everything back, the others go to a view chosen beforehand, and the mark slides to where one is. shots: [{ name, icon }]
const ICONS = {
  back: ['....#####.#..', '...########..', '..##....###..', '.##....####..', '##...........', '##...........', '##.........##', '##.........##', '.##.......##.', '..##.....##..', '...#######...', '....#####....'],
  point: ['..#........##', '..#.......###', '#####....###.', '..#.....####.', '..#....####..', '......####...', '.....####....', '....####.....', '...####......', '..####.......', '.####........', '####.........', '###..........'],
  blossom: ['....##.##....', '...#######...', '...#######...', '.##.#####.##.', '#####...#####', '#####...#####', '####.....####', '.####...####.', '...#######...', '..####.####..', '..####.####..', '...##...##...'],
  guard: ['....#####....', '..##.....##..', '.#...###...#.', '.#..#####..#.', '#..##...##..#', '#..#.....#..#', '#..#.....#..#', '#..#.....#..#', '#..##...##..#', '.#..#####..#.', '.#...###...#.', '..##.....##..', '....#####....'],
  tassel: ['.....###.....', '....#...#....', '.....###.....', '......#......', '.....###.....', '.....###.....', '......#......', '....#####....', '.............', '....#####....', '...#.#.#.#...', '...#.#.#.#...', '...#.#.#.#...'],
  muzzle: ['....#####....', '..#########..', '.###.....###.', '.##.......##.', '##...###...##', '##..#####..##', '##..#####..##', '##..#####..##', '##...###...##', '.##.......##.', '.###.....###.', '..#########..', '....#####....'],
  aim: ['......#......', '......#......', '....#####....', '...#.....#...', '..#.......#..', '..#.......#..', '###...#...###', '..#.......#..', '..#.......#..', '...#.....#...', '....#####....', '......#......', '......#......'],
  slide: ['...............', '#############..', '#############..', '#.#.#.######...', '#.#.#.#########', '#############..', '###############', '###############', '..##...........', '..##...........'],
  grip: ['###########', '###########', '.########.#', '.#######..#', '.######.##.', '######.....', '######.....', '#####......', '#####......', '#####......', '#####......'],
  holo: ['...#########..', '...#.......#..', '...#...#...#..', '...#..#.#..#..', '...#...#...#..', '...#.......#..', '...#########..', '..###########.', '.############.', '.############.', '..............', '##############'],
  laser: ['...............', '######.........', '#######........', '########..#....', '#########......', '###########.###', '#########......', '########..#....', '#######........', '######.........'],
  lamp: ['..........#...#', '.......##...#..', '......###......', '#########..####', '#########......', '#########..####', '......###......', '.......##...#..', '..........#...#'],
  can: ['...............', '...............', '..#############', '..#############', '###############', '###############', '###############', '..#############', '..#############', '...............', '...............'],
  mag: ['.#######.', '.#######.', '.#.....#.', '.#.###.#.', '.#.....#.', '.#.###.#.', '.#.....#.', '.#.###.#.', '.#.....#.', '.#######.', '#########', '#########'],
  apart: ['.########....', '.########....', '.............', '....#######..', '.............', '..########...', '..########...', '..###........', '..###...##...', '..###...##...', '.............', '..###........', '..###........'],
  aim9: ['...............', '...............', '..#..........##', '..##........##.', '###############', '..##........##.', '..#..........##', '...............', '...............'],
  aim120: ['.#....#........', '.##...##.......', '##############.', '.##...##.......', '.#....#........', '........#....#.', '.......##...##.', '.##############', '.......##...##.', '........#....#.'],
  bomb: ['##.............', '.##............', '..##.######....', '...###########.', '...############', '...###########.', '..##.######....', '.##............', '##.............'],
  cruise: ['.....##........', '#.....##.......', '##....####.....', '############...', '#############..', '###############', '##.............', '#..............'],
  tank: ['......###......', '......###......', '...#########...', '.############..', '###############', '###############', '.############..', '...#########...'],
  pod: ['...............', '..#######......', '.#########.....', '###############', '##########.....', '###############', '.#########.....', '..#######......', '...............'],
  bay: ['###############', '#.............#', '#..#########..#', '#.###########.#', '#..#########..#', '#.............#', '##...........##', '.##.........##.', '..##.......##..', '...#.......#...'],
  arms: ['......#......', '......#......', '.....###.....', '#############', '.############', '.#.#.###.#.#.', '.#.#..#..#.#.', '.#.#.....#.#.', '...#.....#...'],
  gun: ['...............', '..........#....', '.#########..#..', '#########.#....', '#########...###', '#########.#....', '.#########..#..', '..........#....', '...............'],
  flare: ['......#......', '..#...#...#..', '...#.....#...', '.....###.....', '....#####....', '##..#####..##', '....#####....', '.....###.....', '...#.....#...', '..#...#...#..', '......#......'],
  evade: ['.......###...', '.........##..', '..........##.', '...........#.', '...#.......#.', '..##......##.', '.###########.', '############.', '.##########..', '..##.........', '...#.........'],
  target: ['####.....####', '#...........#', '#...........#', '......#......', '.....###.....', '....##.##....', '.....###.....', '......#......', '#...........#', '#...........#', '####.....####'],
  wing: ['......#......', '.....###.....', '.....###.....', '...#######...', '......#......', '..#..###..#..', '.###.....###.', '.###.....###.', '#####...#####', '..#.......#..', '.###.....###.'],
  radio: ['..#########..', '.###########.', '.##.##.##.##.', '.###########.', '..#########..', '....###......', '...##........', '..#..........'],
  nose: ['......#......', '......#......', '.....###.....', '.....###.....', '....##.##....', '....#...#....', '...##...##...', '...#.....#...', '..##.....##..', '..#.......#..', '.##.......##.', '.#.........#.', '.###########.'],
  cockpit: ['.............', '.............', '.....####....', '...###..###..', '..##..#...##.', '.##...#....##', '##....#.....#', '#############', '.............', '#############', '#############', '.............'],
  burner: ['.........#...', '####...##....', '######.......', '########.####', '######.......', '######..#####', '######.......', '########.####', '######.......', '####...##....', '.........#...'],
  cam: ['.............', '..#####......', '#############', '#...........#', '#.##..#####.#', '#.##.#######.', '#....###.###.', '#....##...##.', '#....###.###.', '#....#######.', '#.....#####.#', '#############', '....##.##....'],
  under: ['..##.....##..', '..###.#.###..', '...##.#.##...', '....#####....', '###.#####.###', '#############', '.###########.', '...#######...', '.....###.....', '.............', '......#......', '.....###.....', '....#####....'],
  jet: ['......#......', '......#......', '.....###.....', '.....###.....', '.....###.....', '...#######...', '.###########.', '#############', '###.#####.###', '....#####....', '...##.#.##...', '..###.#.###..', '..##.....##..'],
  inspect: ['...#######...', '..#.......#..', '.#.........#.', '#...#####...#', '#..##...##..#', '#..#..#..#..#', '#..##...##..#', '#...#####...#', '.#.........#.', '..#.......#..', '...#######...'],
  sound: ['......#......', '.....##...#..', '....###....#.', '#######.#..#.', '#######..#.##', '#######..#.##', '#######..#.##', '#######.#..#.', '....###....#.', '.....##...#..', '......#......'],
};
const bar = (kind, label, n, tint) => {
  const box = document.createElement('div'); box.className = `bar ${kind} ${tint}`; box.setAttribute('role', 'group'); box.setAttribute('aria-label', label); box.style.setProperty('--n', n);
  const add = (name, icon, act) => {
    const b = document.createElement('button'), rows = ICONS[icon], w = rows[0].length; b.type = 'button'; b.title = name; b.setAttribute('aria-label', name.replace(/ \(.*/, ''));
    b.innerHTML = `<svg viewBox="0 0 ${w} ${rows.length}" width="${w * 2}" height="${rows.length * 2}" shape-rendering="crispEdges" aria-hidden="true"><path fill="currentColor" d="${rows.flatMap((r, y) => [...r].map((c, x) => (c === '#' ? `M${x} ${y}h1v1h-1z` : ''))).join('')}"/></svg>`;
    b.addEventListener('click', () => { act(b); b.blur(); }); box.append(b); return b;
  };
  return { box, add };
};
export function createViews(reset, shots, go, tint = '', key = 'R') {
  const { box, add } = bar('views', 'Views', shots.length + 1, tint);
  let turns = 0; add(`Reset (${key})`, 'back', (b) => { reset(); b.firstChild.style.rotate = `${++turns * -360}deg`; });
  const all = [...box.children, ...shots.map((s, i) => add(`${s.name} (${i + 1})`, s.icon, () => go(i)))];
  document.body.append(box); const mark = (n) => { all.forEach((b, i) => b.setAttribute('aria-pressed', i === n)); box.classList.toggle('off', n < 0); if (n >= 0) box.style.setProperty('--at', n); }; mark(0); // -1: turned by hand, none of them
  return { mark, remove: () => box.remove() };
}

// One small button that turns the sound on and off, behind the views
export function createHush(sound, key = 'N') {
  const { box, add } = bar('hush', 'Sound', 1), b = add(`Sound (${key})`, 'sound', () => turn()), turn = () => { sound.set(!sound.on); b.setAttribute('aria-pressed', sound.on); }; b.setAttribute('aria-pressed', sound.on); document.body.append(box);
  return { turn, remove: () => box.remove() };
}

// The bar in the upper right corner: parts that can be put on and taken off, each lit while it is on, and behind them buttons that do something. parts: [{ id, name, icon }]; first: what is on when nothing was chosen yet; extras: [{ id, name, icon, act, on }], lit from the start with `on`, later through `press`
export function createKit(key, parts, first, turn, extras, tint = '') {
  const { box, add } = bar('kit', 'Attachments', parts.length + extras.length, tint), lit = new Set(first);
  try { const was = JSON.parse(localStorage.getItem(key)); if (Array.isArray(was)) { lit.clear(); was.forEach((id) => parts.some((p) => p.id === id) && lit.add(id)); } } catch { /* private window */ }
  const buttons = Object.fromEntries(parts.map((p) => [p.id, add(p.name, p.icon, () => turn(p.id, !lit.has(p.id)))]));
  const show = (id, on) => { if (on) lit.add(id); else lit.delete(id); buttons[id].setAttribute('aria-pressed', on); try { localStorage.setItem(key, JSON.stringify([...lit])); } catch { /* private window */ } };
  for (const p of parts) buttons[p.id].setAttribute('aria-pressed', lit.has(p.id)); extras.forEach((e, i) => { const b = add(e.name, e.icon, e.act); if (!i) b.classList.add('apart'); buttons[e.id] = b; b.setAttribute('aria-pressed', !!e.on); }); document.body.append(box);
  return { value: [...lit], show, press: (id, on) => buttons[id].setAttribute('aria-pressed', on), remove: () => box.remove() };
}

