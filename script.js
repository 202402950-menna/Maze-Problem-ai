/* ═══════════════════════════════════════════════════════════════════
   INTELLIGENT MAZE SOLVER — script.js
   Algorithms: BFS, DFS, UCS, Greedy Best-First, A*
   Academic Displays: Prolog KB representation, Lisp pseudocode
   ═══════════════════════════════════════════════════════════════════ */

'use strict';

// ── DOM References ──────────────────────────────────────────────────
const canvas      = document.getElementById('mazeCanvas');
const ctx         = canvas.getContext('2d');
const overlay     = document.getElementById('mazeOverlay');
const mazeSizeEl  = document.getElementById('mazeSize');
const mazeSizeVal = document.getElementById('mazeSizeVal');
const speedEl     = document.getElementById('speed');
const speedVal    = document.getElementById('speedVal');
const btnGenerate = document.getElementById('btnGenerate');
const btnSolve    = document.getElementById('btnSolve');
const btnReset    = document.getElementById('btnReset');
const algoItems   = document.querySelectorAll('.algo-item');
const coordDisp   = document.getElementById('coordDisplay');
const termLog     = document.getElementById('terminalLog');
const prologDisp  = document.getElementById('prologDisplay');
const lispDisp    = document.getElementById('lispDisplay');
const statPath    = document.getElementById('statPath');
const statExplored= document.getElementById('statExplored');
const statTime    = document.getElementById('statTime');
const statEff     = document.getElementById('statEff');

// ── State ────────────────────────────────────────────────────────────
let maze = null;        // 2D array: 1=wall, 0=open
let gridSize = 21;
let startCell, goalCell;
let selectedAlgo = 'bfs';
let solving = false;
let animFrame = null;
let comparisonData = {};

const COLORS = {
  wall:     '#0a1820',
  open:     '#0d2030',
  start:    '#00ff88',
  goal:     '#ff3355',
  explored: '#0f3a5a',
  frontier: '#1a6080',
  path:     '#ffaa00',
  pathGlow: '#ffaa0050',
};

// Speed mapping: frames to wait per step
const SPEED_MAP = { 1: 80, 2: 30, 3: 10, 4: 3, 5: 0 };

// ── Utility ──────────────────────────────────────────────────────────
const sleep = ms => new Promise(r => setTimeout(r, ms));

function log(msg, type = '') {
  const div = document.createElement('div');
  div.className = `log-line new${type ? ' ' + type : ''}`;
  div.textContent = `> ${msg}`;
  termLog.appendChild(div);
  termLog.scrollTop = termLog.scrollHeight;
  if (termLog.children.length > 60) termLog.removeChild(termLog.firstChild);
}

function updateStat(el, val) {
  el.textContent = val;
  el.parentElement.classList.add('active');
  setTimeout(() => el.parentElement.classList.remove('active'), 600);
}

// ── Maze Generation (Recursive Backtracker / DFS) ────────────────────
function generateMaze(size) {
  const S = size % 2 === 0 ? size + 1 : size;
  gridSize = S;
  const grid = Array.from({ length: S }, () => Array(S).fill(1));

  function carve(r, c) {
    const dirs = [[0,2],[0,-2],[2,0],[-2,0]].sort(() => Math.random() - 0.5);
    for (const [dr, dc] of dirs) {
      const nr = r + dr, nc = c + dc;
      if (nr > 0 && nr < S && nc > 0 && nc < S && grid[nr][nc] === 1) {
        grid[r + dr/2][c + dc/2] = 0;
        grid[nr][nc] = 0;
        carve(nr, nc);
      }
    }
  }
  grid[1][1] = 0;
  carve(1, 1);

  // Ensure goal reachable
  grid[S-2][S-2] = 0;

  startCell = { r: 1, c: 1 };
  goalCell  = { r: S-2, c: S-2 };

  return grid;
}

// ── Canvas Rendering ─────────────────────────────────────────────────
let cellSize = 0;
let offsetX = 0, offsetY = 0;

function sizeCanvas() {
  const wrapper = canvas.parentElement;
  const W = wrapper.clientWidth  - 32;
  const H = wrapper.clientHeight - 32;
  cellSize = Math.floor(Math.min(W, H) / gridSize);
  const totalW = cellSize * gridSize;
  const totalH = cellSize * gridSize;
  canvas.width  = totalW;
  canvas.height = totalH;
  offsetX = 0; offsetY = 0;
}

function drawMaze(exploredSet = null, pathSet = null, frontierSet = null) {
  if (!maze) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  for (let r = 0; r < gridSize; r++) {
    for (let c = 0; c < gridSize; c++) {
      const x = c * cellSize, y = r * cellSize;
      const key = `${r},${c}`;

      if (maze[r][c] === 1) {
        ctx.fillStyle = COLORS.wall;
      } else if (r === startCell.r && c === startCell.c) {
        ctx.fillStyle = COLORS.start;
      } else if (r === goalCell.r && c === goalCell.c) {
        ctx.fillStyle = COLORS.goal;
      } else if (pathSet && pathSet.has(key)) {
        ctx.fillStyle = COLORS.path;
      } else if (frontierSet && frontierSet.has(key)) {
        ctx.fillStyle = COLORS.frontier;
      } else if (exploredSet && exploredSet.has(key)) {
        ctx.fillStyle = COLORS.explored;
      } else {
        ctx.fillStyle = COLORS.open;
      }
      ctx.fillRect(x, y, cellSize, cellSize);

      // Subtle grid lines
      if (cellSize > 4) {
        ctx.strokeStyle = 'rgba(0,0,0,0.3)';
        ctx.lineWidth = 0.5;
        ctx.strokeRect(x, y, cellSize, cellSize);
      }
    }
  }

  // Glowing start/goal indicators
  if (cellSize >= 4) {
    drawGlowCell(startCell.r, startCell.c, COLORS.start);
    drawGlowCell(goalCell.r, goalCell.c, COLORS.goal);
  }
}

function drawGlowCell(r, c, color) {
  const x = c * cellSize, y = r * cellSize;
  const grad = ctx.createRadialGradient(
    x + cellSize/2, y + cellSize/2, 0,
    x + cellSize/2, y + cellSize/2, cellSize * 1.5
  );
  grad.addColorStop(0, color + '60');
  grad.addColorStop(1, 'transparent');
  ctx.fillStyle = grad;
  ctx.fillRect(x - cellSize, y - cellSize, cellSize*3, cellSize*3);
}

function drawPath(path) {
  if (!path || path.length < 2 || cellSize < 2) return;
  ctx.strokeStyle = COLORS.path;
  ctx.lineWidth = Math.max(1, cellSize * 0.35);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = COLORS.pathGlow;
  ctx.shadowBlur = 8;
  ctx.beginPath();
  for (let i = 0; i < path.length; i++) {
    const x = path[i].c * cellSize + cellSize/2;
    const y = path[i].r * cellSize + cellSize/2;
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.shadowBlur = 0;
}

// ── Neighbor Helper ──────────────────────────────────────────────────
function getNeighbors(r, c) {
  const dirs = [[0,1],[1,0],[0,-1],[-1,0]];
  return dirs
    .map(([dr, dc]) => ({ r: r+dr, c: c+dc }))
    .filter(n => n.r >= 0 && n.r < gridSize && n.c >= 0 && n.c < gridSize && maze[n.r][n.c] === 0);
}

function heuristic(a, b) {
  return Math.abs(a.r - b.r) + Math.abs(a.c - b.c); // Manhattan
}

function cellKey(r, c) { return `${r},${c}`; }

// ── Algorithm Runners ────────────────────────────────────────────────
// All return { path, explored, time } — run instantly for comparison table
// but can also run with visualization using async generator pattern.

function runBFS(mazeGrid, start, goal, onStep) {
  const t0 = performance.now();
  const visited = new Set();
  const parent  = new Map();
  const queue   = [start];
  const key = (n) => cellKey(n.r, n.c);
  visited.add(key(start));
  let exploredCount = 0;
  const steps = [];

  while (queue.length) {
    const cur = queue.shift();
    exploredCount++;
    steps.push({ type: 'explore', node: cur, visited: new Set(visited) });
    if (cur.r === goal.r && cur.c === goal.c) break;
    for (const nb of getNeighbors(cur.r, cur.c)) {
      if (!visited.has(key(nb))) {
        visited.add(key(nb));
        parent.set(key(nb), cur);
        queue.push(nb);
      }
    }
  }
  const path = reconstructPath(parent, start, goal);
  return { path, explored: exploredCount, time: performance.now() - t0, steps };
}

function runDFS(mazeGrid, start, goal) {
  const t0 = performance.now();
  const visited = new Set();
  const parent  = new Map();
  const stack   = [start];
  const key = (n) => cellKey(n.r, n.c);
  visited.add(key(start));
  let exploredCount = 0;
  const steps = [];

  while (stack.length) {
    const cur = stack.pop();
    if (visited.has(key(cur)) && cur !== start) { /* already done */ }
    exploredCount++;
    steps.push({ type: 'explore', node: cur, visited: new Set(visited) });
    if (cur.r === goal.r && cur.c === goal.c) break;
    for (const nb of getNeighbors(cur.r, cur.c)) {
      if (!visited.has(key(nb))) {
        visited.add(key(nb));
        parent.set(key(nb), cur);
        stack.push(nb);
      }
    }
  }
  const path = reconstructPath(parent, start, goal);
  return { path, explored: exploredCount, time: performance.now() - t0, steps };
}

function runUCS(mazeGrid, start, goal) {
  // Uniform cost: all edges cost 1, so equivalent to BFS on unweighted; we track g-cost
  const t0 = performance.now();
  const cost    = new Map();
  const parent  = new Map();
  const key = (n) => cellKey(n.r, n.c);
  cost.set(key(start), 0);
  const pq = [{ node: start, g: 0 }];
  let exploredCount = 0;
  const steps = [];
  const visited = new Set();

  while (pq.length) {
    pq.sort((a, b) => a.g - b.g);
    const { node: cur, g } = pq.shift();
    if (visited.has(key(cur))) continue;
    visited.add(key(cur));
    exploredCount++;
    steps.push({ type: 'explore', node: cur, visited: new Set(visited) });
    if (cur.r === goal.r && cur.c === goal.c) break;
    for (const nb of getNeighbors(cur.r, cur.c)) {
      const newG = g + 1;
      if (!cost.has(key(nb)) || newG < cost.get(key(nb))) {
        cost.set(key(nb), newG);
        parent.set(key(nb), cur);
        pq.push({ node: nb, g: newG });
      }
    }
  }
  const path = reconstructPath(parent, start, goal);
  return { path, explored: exploredCount, time: performance.now() - t0, steps };
}

function runGBFS(mazeGrid, start, goal) {
  const t0 = performance.now();
  const visited = new Set();
  const parent  = new Map();
  const key = (n) => cellKey(n.r, n.c);
  const pq = [{ node: start, h: heuristic(start, goal) }];
  visited.add(key(start));
  let exploredCount = 0;
  const steps = [];

  while (pq.length) {
    pq.sort((a, b) => a.h - b.h);
    const { node: cur } = pq.shift();
    exploredCount++;
    steps.push({ type: 'explore', node: cur, visited: new Set(visited) });
    if (cur.r === goal.r && cur.c === goal.c) break;
    for (const nb of getNeighbors(cur.r, cur.c)) {
      if (!visited.has(key(nb))) {
        visited.add(key(nb));
        parent.set(key(nb), cur);
        pq.push({ node: nb, h: heuristic(nb, goal) });
      }
    }
  }
  const path = reconstructPath(parent, start, goal);
  return { path, explored: exploredCount, time: performance.now() - t0, steps };
}

function runAStar(mazeGrid, start, goal) {
  const t0 = performance.now();
  const g     = new Map();
  const f     = new Map();
  const parent= new Map();
  const key = (n) => cellKey(n.r, n.c);
  g.set(key(start), 0);
  f.set(key(start), heuristic(start, goal));
  const open   = new Set([key(start)]);
  const closed = new Set();
  const nodeMap= new Map([[key(start), start]]);
  let exploredCount = 0;
  const steps = [];

  while (open.size) {
    // Pick node with lowest f
    let curKey = [...open].reduce((a, b) => (f.get(a)||Infinity) < (f.get(b)||Infinity) ? a : b);
    const cur = nodeMap.get(curKey);
    open.delete(curKey);
    closed.add(curKey);
    exploredCount++;
    steps.push({ type: 'explore', node: cur, visited: new Set(closed) });
    if (cur.r === goal.r && cur.c === goal.c) break;
    for (const nb of getNeighbors(cur.r, cur.c)) {
      const nbKey = key(nb);
      if (closed.has(nbKey)) continue;
      const tentG = (g.get(curKey) || 0) + 1;
      if (!open.has(nbKey) || tentG < (g.get(nbKey) || Infinity)) {
        parent.set(nbKey, cur);
        g.set(nbKey, tentG);
        f.set(nbKey, tentG + heuristic(nb, goal));
        nodeMap.set(nbKey, nb);
        open.add(nbKey);
      }
    }
  }
  const path = reconstructPath(parent, start, goal);
  return { path, explored: exploredCount, time: performance.now() - t0, steps };
}

function reconstructPath(parent, start, goal) {
  const key = (n) => cellKey(n.r, n.c);
  const goalKey = key(goal);
  if (!parent.has(goalKey) && !(start.r === goal.r && start.c === goal.c)) return [];
  const path = [];
  let cur = goal;
  while (cur) {
    path.unshift(cur);
    const p = parent.get(key(cur));
    if (!p) break;
    cur = p;
  }
  return path;
}

// Algorithm dispatcher
function runAlgorithm(name) {
  switch (name) {
    case 'bfs':   return runBFS(maze, startCell, goalCell);
    case 'dfs':   return runDFS(maze, startCell, goalCell);
    case 'ucs':   return runUCS(maze, startCell, goalCell);
    case 'gbfs':  return runGBFS(maze, startCell, goalCell);
    case 'astar': return runAStar(maze, startCell, goalCell);
  }
}

// ── Visualization Engine ─────────────────────────────────────────────
async function visualizeSolve(result) {
  const { steps, path } = result;
  const delay = SPEED_MAP[parseInt(speedEl.value)];
  const explored = new Set();
  const frontier = new Set();
  const key = (n) => cellKey(n.r, n.c);

  let stepCount = 0;
  const batchSize = delay === 0 ? 50 : delay < 5 ? 10 : 1;

  for (let i = 0; i < steps.length; i++) {
    if (!solving) break;
    const { node } = steps[i];
    explored.add(key(node));
    frontier.delete(key(node));

    stepCount++;
    if (stepCount % batchSize === 0 || i === steps.length - 1) {
      drawMaze(explored, null, frontier);
      updateStat(statExplored, explored.size);
      if (delay > 0) await sleep(delay);
      else await sleep(0); // yield to browser
    }
  }

  // Draw final path animated
  if (path.length) {
    const pathSet = new Set();
    for (let i = 0; i < path.length; i++) {
      if (!solving) break;
      pathSet.add(key(path[i]));
      drawMaze(explored, pathSet, null);
      drawPath(path.slice(0, i+1));
      if (delay > 2) await sleep(Math.max(delay, 20));
      else if (i % 3 === 0) await sleep(0);
    }
    drawMaze(explored, pathSet, null);
    drawPath(path);
  } else {
    drawMaze(explored, null, null);
    log('No path found!', 'err');
  }
}

// ── Prolog KB Generator ──────────────────────────────────────────────
function generatePrologKB(size) {
  const lines = [];
  lines.push('<span class="code-comment">% Prolog Maze Knowledge Base</span>');
  lines.push('<span class="code-comment">% Facts: cell/2, wall/2, open/2</span>');
  lines.push('');
  lines.push(`<span class="code-pred">maze_size</span>(<span class="code-num">${size}</span>, <span class="code-num">${size}</span>).`);
  lines.push(`<span class="code-pred">start_cell</span>(<span class="code-num">1</span>, <span class="code-num">1</span>).`);
  lines.push(`<span class="code-pred">goal_cell</span>(<span class="code-num">${size-2}</span>, <span class="code-num">${size-2}</span>).`);
  lines.push('');
  lines.push('<span class="code-comment">% Adjacency rule (4-directional)</span>');
  lines.push(`<span class="code-pred">adjacent</span>(R, C, NR, C) :- NR <span class="code-kw">is</span> R+1, <span class="code-pred">open</span>(NR,C).`);
  lines.push(`<span class="code-pred">adjacent</span>(R, C, NR, C) :- NR <span class="code-kw">is</span> R-1, <span class="code-pred">open</span>(NR,C).`);
  lines.push(`<span class="code-pred">adjacent</span>(R, C, R, NC) :- NC <span class="code-kw">is</span> C+1, <span class="code-pred">open</span>(R,NC).`);
  lines.push(`<span class="code-pred">adjacent</span>(R, C, R, NC) :- NC <span class="code-kw">is</span> C-1, <span class="code-pred">open</span>(R,NC).`);
  lines.push('');
  lines.push('<span class="code-comment">% Sample open cells (auto-generated)</span>');

  // Sample a few open cells
  let count = 0;
  for (let r = 0; r < Math.min(size, 10) && count < 8; r++) {
    for (let c = 0; c < Math.min(size, 10) && count < 8; c++) {
      if (maze && maze[r] && maze[r][c] === 0) {
        lines.push(`<span class="code-pred">open</span>(<span class="code-num">${r}</span>, <span class="code-num">${c}</span>).`);
        count++;
      }
    }
  }
  lines.push('<span class="code-comment">% ... (all open cells generated)</span>');
  return lines.join('\n');
}

// ── Lisp Pseudocode Generator ─────────────────────────────────────────
const LISP_CODE = {
  bfs: `<span class="code-comment">; LISP — Breadth-First Search</span>
<span class="code-comment">; Explores nodes level by level</span>
(<span class="code-kw">defun</span> <span class="code-fn">bfs</span> (maze start goal)
  (<span class="code-kw">let</span> ((queue (list (list start)))
        (visited (make-hash-table)))
    (<span class="code-kw">loop</span>
      (<span class="code-kw">when</span> (null queue) (return nil))
      (<span class="code-kw">let*</span> ((path (pop queue))
             (node (car (last path))))
        (<span class="code-kw">when</span> (equalp node goal) (return path))
        (<span class="code-kw">unless</span> (gethash node visited)
          (setf (gethash node visited) t)
          (<span class="code-fn">dolist</span> (nb (<span class="code-fn">neighbors</span> maze node))
            (push (append path (list nb)) queue)))))))`,

  dfs: `<span class="code-comment">; LISP — Depth-First Search</span>
<span class="code-comment">; Explores deepest nodes first (stack)</span>
(<span class="code-kw">defun</span> <span class="code-fn">dfs</span> (maze start goal)
  (<span class="code-kw">let</span> ((stack (list (list start)))
        (visited (make-hash-table)))
    (<span class="code-kw">loop</span>
      (<span class="code-kw">when</span> (null stack) (return nil))
      (<span class="code-kw">let*</span> ((path (pop stack))
             (node (car (last path))))
        (<span class="code-kw">when</span> (equalp node goal) (return path))
        (<span class="code-kw">unless</span> (gethash node visited)
          (setf (gethash node visited) t)
          (<span class="code-fn">dolist</span> (nb (<span class="code-fn">neighbors</span> maze node))
            (push (append path (list nb)) stack)))))))`,

  ucs: `<span class="code-comment">; LISP — Uniform Cost Search</span>
<span class="code-comment">; Priority queue ordered by path cost g(n)</span>
(<span class="code-kw">defun</span> <span class="code-fn">ucs</span> (maze start goal)
  (<span class="code-kw">let</span> ((pq (list (cons <span class="code-num">0</span> (list start))))
        (cost (make-hash-table)))
    (setf (gethash start cost) <span class="code-num">0</span>)
    (<span class="code-kw">loop</span>
      (<span class="code-kw">when</span> (null pq) (return nil))
      (setq pq (<span class="code-fn">sort</span> pq #'< :key #'car))
      (<span class="code-kw">let*</span> ((entry (pop pq))
             (g (<span class="code-fn">car</span> entry))
             (path (<span class="code-fn">cdr</span> entry))
             (node (<span class="code-fn">car</span> (<span class="code-fn">last</span> path))))
        (<span class="code-kw">when</span> (equalp node goal) (return path))
        (<span class="code-fn">dolist</span> (nb (<span class="code-fn">neighbors</span> maze node))
          (<span class="code-kw">let</span> ((new-g (+ g <span class="code-num">1</span>)))
            (<span class="code-kw">when</span> (< new-g (gethash nb cost most-positive-fixnum))
              (setf (gethash nb cost) new-g)
              (push (cons new-g (append path (list nb))) pq))))))))`,

  gbfs: `<span class="code-comment">; LISP — Greedy Best-First Search</span>
<span class="code-comment">; Priority = heuristic h(n) only</span>
(<span class="code-kw">defun</span> <span class="code-fn">gbfs</span> (maze start goal)
  (<span class="code-kw">let</span> ((pq (list (cons (<span class="code-fn">heuristic</span> start goal) (list start))))
        (visited (make-hash-table)))
    (<span class="code-kw">loop</span>
      (<span class="code-kw">when</span> (null pq) (return nil))
      (setq pq (<span class="code-fn">sort</span> pq #'< :key #'car))
      (<span class="code-kw">let*</span> ((entry (pop pq))
             (path (<span class="code-fn">cdr</span> entry))
             (node (<span class="code-fn">car</span> (<span class="code-fn">last</span> path))))
        (<span class="code-kw">when</span> (equalp node goal) (return path))
        (<span class="code-kw">unless</span> (gethash node visited)
          (setf (gethash node visited) t)
          (<span class="code-fn">dolist</span> (nb (<span class="code-fn">neighbors</span> maze node))
            (push (cons (<span class="code-fn">heuristic</span> nb goal)
                        (append path (list nb))) pq)))))))`,

  astar: `<span class="code-comment">; LISP — A* Search</span>
<span class="code-comment">; Priority = f(n) = g(n) + h(n)</span>
(<span class="code-kw">defun</span> <span class="code-fn">a-star</span> (maze start goal)
  (<span class="code-kw">let</span> ((open (list (list <span class="code-num">0</span> <span class="code-num">0</span> start (list start))))
        (g-cost (make-hash-table)))
    (setf (gethash start g-cost) <span class="code-num">0</span>)
    (<span class="code-kw">loop</span>
      (<span class="code-kw">when</span> (null open) (return nil))
      (setq open (<span class="code-fn">sort</span> open #'< :key #'car))
      (<span class="code-kw">let*</span> ((entry (pop open))
             (g    (<span class="code-fn">second</span> entry))
             (node (<span class="code-fn">third</span>  entry))
             (path (<span class="code-fn">fourth</span> entry)))
        (<span class="code-kw">when</span> (equalp node goal) (return path))
        (<span class="code-fn">dolist</span> (nb (<span class="code-fn">neighbors</span> maze node))
          (<span class="code-kw">let*</span> ((new-g (+ g <span class="code-num">1</span>))
                 (h     (<span class="code-fn">heuristic</span> nb goal))
                 (f     (+ new-g h)))
            (<span class="code-kw">when</span> (< new-g (gethash nb g-cost most-positive-fixnum))
              (setf (gethash nb g-cost) new-g)
              (push (list f new-g nb (append path (list nb))) open))))))))`,
};

// ── Comparison Runner ────────────────────────────────────────────────
function runAllAlgorithms() {
  if (!maze) return;
  const algos = ['bfs', 'dfs', 'ucs', 'gbfs', 'astar'];
  comparisonData = {};
  for (const algo of algos) {
    const result = runAlgorithm(algo);
    comparisonData[algo] = {
      path: result.path.length,
      explored: result.explored,
      time: result.time.toFixed(2),
    };
  }
  updateComparisonTable();
}

function updateComparisonTable() {
  const algos = ['bfs', 'dfs', 'ucs', 'gbfs', 'astar'];
  // Find best (shortest path, fewest explored)
  const minPath = Math.min(...algos.map(a => comparisonData[a]?.path || Infinity).filter(v => v > 0));
  const minExp  = Math.min(...algos.map(a => comparisonData[a]?.explored || Infinity));

  for (const algo of algos) {
    const row = document.getElementById(`comp-${algo}`);
    if (!row) continue;
    const d = comparisonData[algo];
    if (!d) continue;
    const cells = row.querySelectorAll('span');
    cells[1].textContent = d.path || 'N/A';
    cells[2].textContent = d.explored;
    cells[3].textContent = d.time + 'ms';
    row.classList.remove('active-algo', 'best');
    if (algo === selectedAlgo) row.classList.add('active-algo');
    else if (d.path === minPath && d.path > 0) row.classList.add('best');
  }
}

// ── Main Controls ────────────────────────────────────────────────────
function generateNewMaze() {
  solving = false;
  const size = parseInt(mazeSizeEl.value);
  log(`Generating ${size}×${size} maze...`);
  maze = generateMaze(size);
  sizeCanvas();
  drawMaze();
  coordDisp.textContent = `GRID: ${gridSize}×${gridSize}`;
  overlay.classList.add('hidden');

  // Update Prolog KB
  prologDisp.innerHTML = generatePrologKB(gridSize);

  // Run all algorithms silently for comparison
  log('Running algorithm benchmarks...');
  setTimeout(() => {
    runAllAlgorithms();
    log(`Benchmarks complete. ${Object.keys(comparisonData).length} algorithms compared.`);
  }, 50);

  // Reset stats
  statPath.textContent = '--';
  statExplored.textContent = '--';
  statTime.textContent = '--';
  statEff.textContent = '--';

  btnSolve.disabled = false;
  btnReset.disabled = false;
  log(`Maze generated. Start: (1,1) → Goal: (${gridSize-2},${gridSize-2})`);
}

async function solveMaze() {
  if (!maze || solving) return;
  solving = true;
  btnSolve.disabled = true;
  btnGenerate.disabled = true;

  // Update Lisp display
  lispDisp.innerHTML = LISP_CODE[selectedAlgo] || '';

  log(`Solving with ${selectedAlgo.toUpperCase()}...`);
  const t0 = performance.now();
  const result = runAlgorithm(selectedAlgo);
  const t1 = performance.now();

  log(`Algorithm complete in ${(t1-t0).toFixed(2)}ms`);
  log(`Explored: ${result.explored} nodes`);

  await visualizeSolve(result);

  if (result.path.length > 0) {
    const eff = ((result.path.length / result.explored) * 100).toFixed(1);
    updateStat(statPath, result.path.length);
    updateStat(statExplored, result.explored);
    updateStat(statTime, (t1-t0).toFixed(2));
    updateStat(statEff, eff);
    log(`Path found: ${result.path.length} steps. Efficiency: ${eff}%`);
  } else {
    log('No path found between start and goal.', 'err');
  }

  // Update comparison with current algo highlighted
  updateComparisonTable();

  solving = false;
  btnSolve.disabled = false;
  btnGenerate.disabled = false;
}

function resetView() {
  solving = false;
  if (maze) {
    drawMaze();
    log('View reset.');
  }
  statPath.textContent = '--';
  statExplored.textContent = '--';
  statTime.textContent = '--';
  statEff.textContent = '--';
  btnSolve.disabled = false;
}

// ── Event Listeners ──────────────────────────────────────────────────
btnGenerate.addEventListener('click', generateNewMaze);
btnSolve.addEventListener('click', solveMaze);
btnReset.addEventListener('click', resetView);

mazeSizeEl.addEventListener('input', () => {
  const v = parseInt(mazeSizeEl.value);
  const s = v % 2 === 0 ? v + 1 : v;
  mazeSizeVal.textContent = `${s}×${s}`;
});

speedEl.addEventListener('input', () => {
  speedVal.textContent = `×${speedEl.value}`;
});

algoItems.forEach(item => {
  item.addEventListener('click', () => {
    algoItems.forEach(i => i.classList.remove('active'));
    item.classList.add('active');
    selectedAlgo = item.dataset.algo;
    lispDisp.innerHTML = LISP_CODE[selectedAlgo] || '';
    updateComparisonTable();
    log(`Algorithm selected: ${selectedAlgo.toUpperCase()}`);
  });
});

// ── Window Resize ────────────────────────────────────────────────────
let resizeTimer;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if (maze) { sizeCanvas(); drawMaze(); }
  }, 150);
});

// ── Init ─────────────────────────────────────────────────────────────
(function init() {
  lispDisp.innerHTML = LISP_CODE[selectedAlgo];
  mazeSizeVal.textContent = `${parseInt(mazeSizeEl.value)}×${parseInt(mazeSizeEl.value)}`;
  speedVal.textContent = `×${speedEl.value}`;
  log('Intelligent Maze Solver v1.0 loaded.');
  log('Select algorithm, then click GENERATE_MAZE.');
})();
