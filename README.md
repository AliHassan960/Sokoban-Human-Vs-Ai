# Sokoban Human vs AI

A browser-based Sokoban game and an Artificial Intelligence search-algorithm
demonstration. Players solve a seven-level crate-pushing campaign, request
limited hints, watch AI-generated solutions, compare human and AI results, and
run A* versus IDA* benchmarks.

The frontend is built with React and TypeScript. The web server is an Express
application with Vite middleware in development. Sokoban search, persistence,
and benchmarking run in Python 3 through a JSON command-line bridge.

## Contents

- [Features](#features)
- [Levels](#levels)
- [Controls](#controls)
- [Technology stack](#technology-stack)
- [Architecture and request flow](#architecture-and-request-flow)
- [Project structure](#project-structure)
- [Sokoban model and algorithms](#sokoban-model-and-algorithms)
- [Evaluation and benchmark metrics](#evaluation-and-benchmark-metrics)
- [Database and progress](#database-and-progress)
- [HTTP API](#http-api)
- [Setup and run](#setup-and-run)
- [Sharing the game](#sharing-the-game)
- [Python commands](#python-commands)
- [Generated files](#generated-files)

## Features

### Play Hub

- Seven Sokoban levels with sequential campaign unlocks.
- Player movement using WASD or the arrow keys.
- On-screen D-pad, Undo, and Restart controls.
- Mobile-friendly board sizing and swipe movement.
- Move, crate-push, and elapsed-time counters.
- Progress saved between visits on the server.
- Campaign-wide **Relock All Levels** action. It resets campaign progress and
  challenge history, leaving Level 1 unlocked.
- Limited AI hints by level:

| Levels | Hint allowance per level |
|---|---:|
| 1-2 | 0 |
| 3-4 | 1 |
| 5-6 | 2 |
| 7 | 3 |

### AI Solver

- Run either A* or IDA* against any level.
- View the complete solution as individual walking and pushing moves.
- Play, pause, step, and scrub through the solution.
- Adjust the solution playback speed.
- Review search statistics, including execution time, expanded/generated
  nodes, deadlocks, and traced Python memory.

### Human vs AI

- Play a campaign level and compare your solution with A* or IDA*.
- Human play time is measured separately from AI solve time.
- Human completion synchronizes with the Play Hub campaign.
- Completed challenges are recorded for later comparison.

### Evaluation

- Benchmark A* and IDA* on one level or across the seven-level suite.
- Compare search time, node counts, memory, and solution results.
- Review benchmark history and paired algorithm summaries.
- Export benchmark results as CSV.
- Generate comparison graphs. Matplotlib is optional; the graph module has a
  built-in Python SVG renderer as a fallback.

## Levels

The following optimal push counts and move counts are from the current level
layouts solved with A*. Runtime depends on the computer running the solver.

| Level | Name | Difficulty | Crates | Hint allowance | Optimal pushes | Moves in returned solution |
|---:|---|---|---:|---:|---:|---:|
| 1 | Warehouse Entry | Normal | 2 | 0 | 11 | 65 |
| 2 | Twin Bays | Normal | 4 | 0 | 12 | 54 |
| 3 | Corridor Shift | Medium | 4 | 1 | 22 | 90 |
| 4 | Loading Junction | Hard | 4 | 1 | 22 | 90 |
| 5 | Corner Vault | Very Hard | 6 | 2 | 18 | 80 |
| 6 | Narrow Passage | Expert | 6 | 2 | 16 | 83 |
| 7 | Central Depot | Master | 7 | 3 | 20 | 90 |

Levels are defined as ASCII maps in `levels.py`. The map symbols are:

| Symbol | Meaning |
|---|---|
| `#` | Wall |
| ` ` | Empty floor |
| `@` | Player |
| `+` | Player standing on a target |
| `$` | Crate |
| `.` | Target |
| `*` | Crate standing on a target |

Each level must contain the same number of crates and targets, and a player
starting position.

## Controls

| Action | Keyboard | Touch / pointer |
|---|---|---|
| Move | Arrow keys or W/A/S/D | Swipe on the board or use the D-pad |
| Undo | Z or U | Undo button |
| Restart current level | R | Restart button |
| Request a hint | H in Play Hub | AI Hint button |

The D-pad and board controls are also available on phone-sized screens.

## Technology stack

### Frontend

- React 19
- TypeScript
- Vite 8
- Tailwind CSS 4 and its Vite plugin
- Lucide React icons
- Motion animations

### Web server and API

- Node.js
- Express 4
- `tsx` to run the TypeScript server without a separate compile step
- Vite middleware and HMR in development

### AI, persistence, and evaluation

- Python 3.10 or later
- Python standard library for search, BFS, SQLite, CSV, and memory tracing
- SQLite for campaign progress, challenge history, and benchmark records
- Optional Matplotlib for benchmark graph PNG rendering

The browser UI does not call an external AI service. A* and IDA* are local
Python implementations in this project.

## Architecture and request flow

```text
Browser (React / TypeScript)
          |
          | HTTP requests to /api/*
          v
Express server (server.ts)
          |
          | starts python_bridge.py and exchanges JSON over stdin/stdout
          v
Python bridge (python_bridge.py)
     |          |             |
     v          v             v
  A* / IDA*   SQLite      Evaluation
```

In development, Express serves the Vite frontend and handles `/api/*` requests
on the same port. The Python bridge is started as a child process for each
request that needs backend work. Python writes a JSON response to stdout; the
Express server returns it to the browser.

## Project structure

```text
.
├── algorithms/
│   ├── astar.py           # Push-based A* search and solution reconstruction
│   ├── deadlock.py        # Static and dynamic deadlock checks
│   ├── heuristic.py       # Manhattan-distance crate/target matching
│   └── ida_star.py        # Iterative Deepening A* search
├── evaluation/
│   ├── benchmark.py       # Runs A* and IDA* comparisons
│   ├── graphs.py          # PNG/SVG benchmark graphs
│   └── metrics.py         # Metric summaries and CSV export
├── public/
│   └── favicon.ico        # Static browser icon
├── src/
│   ├── components/        # Game screens, board, and controls
│   ├── types/             # Frontend TypeScript types
│   ├── utils/             # Browser game engine and audio
│   ├── App.tsx            # Main navigation and application state
│   ├── index.css          # Tailwind import and global styles
│   └── main.tsx           # React browser entry point
├── app.py                 # Optional standalone Python API server
├── database.py            # SQLite schema and persistence operations
├── index.html             # Vite HTML entry point
├── levels.py              # Seven level definitions and serialization
├── package.json           # Node dependencies and scripts
├── python_bridge.py       # JSON command-line interface for Python features
├── server.ts              # Express + Vite server and Python process bridge
├── sokoban_state.py       # Board, state, legal pushes, and walking paths
├── tsconfig.json          # TypeScript compiler configuration
└── vite.config.ts         # React, Tailwind, and Vite configuration
```

## Sokoban model and algorithms

### Board and state representation

`SokobanBoard` stores the static walls, targets, initial crates, and initial
player position. A search state stores the crate positions and player position.

The player can walk freely between pushes, so the search does not create one
search node per walking step. Instead, it:

1. Uses breadth-first search (BFS) to find every floor cell reachable by the
   player without moving a crate.
2. Considers a crate push legal only if the player can reach the square behind
   that crate and the destination square is free.
3. Normalizes the player's position to a canonical representative of the
   reachable area. States with the same crate positions and the same reachable
   player region can therefore share one search key.
4. Reconstructs shortest walking paths between pushes after a solution is
   found.

This push-based representation reduces duplicate search caused by equivalent
player walking positions. The optimization objective is the number of crate
pushes; walking moves are reconstructed for display and counted separately.

### A* search

The A* implementation is in `algorithms/astar.py`. It orders states by:

```text
f(n) = g(n) + h(n)
```

- `g(n)` is the number of pushes so far.
- `h(n)` is the estimated minimum number of remaining pushes.

A priority queue (`heapq`) selects the lowest-cost state. A best-known `g`
cost, closed set, and parent map avoid redundant expansions and reconstruct the
push sequence. The implementation has time and maximum-expansion limits.

### IDA* search

The IDA* implementation is in `algorithms/ida_star.py`. It uses the same
push-based states and heuristic as A*, but performs depth-first searches under
an `f`-cost threshold:

1. Begin with the initial state's heuristic as the threshold.
2. Search paths whose `g + h` value does not exceed the threshold.
3. If no solution is found, raise the threshold to the smallest over-limit
   value encountered.
4. Repeat until a solution is found or the resource limit is reached.

IDA* typically retains less search data than A* but may revisit states across
threshold iterations. It uses path-cycle avoidance and a per-iteration
best-cost table. It also has time and maximum-expansion limits.

### Admissible matching heuristic

`algorithms/heuristic.py` calculates a minimum-cost assignment between crates
and targets. It uses Manhattan distance:

```text
distance(crate, target) = |crate row - target row|
                        + |crate column - target column|
```

A bitmask dynamic-programming procedure finds the minimum total assignment
cost while assigning each crate to a distinct target. This is a lower bound:
walls and other crates can add pushes, but cannot make the necessary Manhattan
distance smaller. The heuristic is therefore admissible for push-optimal A*
and IDA* search.

### Deadlock detection

`algorithms/deadlock.py` prunes states with known crate traps:

1. **Non-target corners:** a crate in a wall corner cannot be pushed out.
2. **Static pull-unreachable squares:** a reverse reachability search starts
   from all targets and finds floor positions from which a crate could
   theoretically be pulled to a target on an otherwise empty board. Other
   floor squares are static deadlocks.
3. **2x2 freezes:** a 2-by-2 block completely occupied by walls and crates is
   rejected if at least one crate is not already on a target.

These checks are used by both search algorithms.

## Evaluation and benchmark metrics

The Evaluation screen runs both algorithms on the same initial level or on the
complete level set. The benchmark code records:

- Solved and timed-out status
- Execution time
- Expanded and generated node counts
- Deadlocks detected
- Solution push and move counts
- Current and peak traced Python memory

Memory measurements use Python's `tracemalloc`. They are traced Python
allocations, not total operating-system process memory. Benchmark results are
stored in SQLite and can be exported as CSV. Graphs are written to the
`generated_graphs/` folder when graph generation is run.

## Database and progress

`database.py` creates `sokoban_data.db` in the project directory when the
backend first needs the database. The database contains:

- `level_progress`: completed levels and best move, push, and time results.
- `challenge_logs`: Human vs AI challenge results.
- `benchmark_runs`: A* and IDA* benchmark records.

The `Relock All Levels` action clears campaign progress and challenge history.
It does not clear benchmark records.

There are no user accounts or per-visitor campaign profiles. Users connected
to the same server share its SQLite data. Opening a `?new=1` link resets that
shared campaign progress and challenge history for everyone using that server;
it does not create a private campaign for each friend.

## HTTP API

The Express server exposes these routes:

| Method | Route | Purpose |
|---|---|---|
| `GET` | `/api/levels` | Get levels, unlock state, progress, and recent challenges |
| `POST` | `/api/solve` | Solve a level with A* or IDA* |
| `POST` | `/api/hint` | Calculate a hint for the current board |
| `POST` | `/api/progress` | Save a completed level result |
| `POST` | `/api/progress/reset` | Reset campaign progress and challenge history |
| `POST` | `/api/challenge` | Save a Human vs AI challenge |
| `POST` | `/api/benchmark` | Run benchmark for one level or all levels |
| `GET` | `/api/benchmarks` | Get saved benchmark report |
| `POST` | `/api/benchmarks/clear` | Clear saved benchmark records |
| `GET` | `/api/benchmarks/csv` | Download benchmark CSV |

JSON request bodies are used for POST endpoints. The Python command handlers
and JSON serialization live in `python_bridge.py`.

## Setup and run

### Requirements

- Windows, macOS, or Linux
- Node.js compatible with Vite 8 (Node.js 20.19+ or 22.12+)
- Python 3.10 or later available on `PATH`
- npm (installed with Node.js)

On Windows, `py` should be available. The Express server starts Python using
`python` by default; set `PYTHON_EXECUTABLE` if a different executable is
needed.

### First-time setup

In PowerShell:

```powershell
cd C:\Users\HF\Desktop\sokoban-human-vs-ai
npm install
npm run dev
```

Open **http://localhost:3000** in a browser. Keep the terminal open while
playing. Press **Ctrl+C** in that terminal to stop the server.

After dependencies have been installed, subsequent runs only need:

```powershell
cd C:\Users\HF\Desktop\sokoban-human-vs-ai
npm run dev
```

### If port 3000 is already in use

Start the app on another port:

```powershell
cd C:\Users\HF\Desktop\sokoban-human-vs-ai
$env:PORT="3001"
npm run dev
```

Then open **http://localhost:3001**.

### Production build and run

```powershell
cd C:\Users\HF\Desktop\sokoban-human-vs-ai
npm run build
npm start
```

The production server serves the generated `dist/` frontend and API on port
3000 by default.

### Type checking

```powershell
npm run lint
```

This script runs `tsc --noEmit` to check TypeScript types.

## Sharing the game

`localhost` is only reachable on the computer running the server. To share the
game over the internet, use a tunnel or deploy it to a hosting service. A
development tunnel URL works only while the local server and tunnel are
running.

For example:

```text
https://your-tunnel-url/?new=1
```

The `?new=1` query asks the app to reset campaign progress when it loads. Since
progress is stored in the shared server database, this resets it for all
visitors using that server. It is not a per-friend or per-browser save.

The Share Level 1 Link button has been removed from the screen, but the
`?new=1` URL behavior remains available.

## Python commands

Run the seven-level A* versus IDA* benchmark directly:

```powershell
cd C:\Users\HF\Desktop\sokoban-human-vs-ai
'{"time_limit_sec":20.0}' | py python_bridge.py benchmark
```

Run a single algorithm for one level:

```powershell
'{"level_id":7,"algorithm":"A*","time_limit_sec":30}' | py python_bridge.py solve
'{"level_id":7,"algorithm":"IDA*","time_limit_sec":30}' | py python_bridge.py solve
```

The standalone Python API server is also available:

```powershell
py app.py
```

It listens on **http://localhost:5000**. Flask is optional; without it, the
server uses Python's built-in `http.server`. The full web app normally uses the
Express server and its Python bridge instead.

## Generated files

- `dist/`: production frontend output created by `npm run build`.
- `node_modules/`: installed npm dependencies.
- `sokoban_data.db`: locally saved campaign and benchmark database.
- `generated_graphs/`: benchmark graph outputs recreated by evaluation.
- `__pycache__/`: Python bytecode cache.

These are generated/runtime files and are excluded by `.gitignore` where
appropriate. The source for graph generation is `evaluation/graphs.py`; do not
remove it if benchmark graph functionality is needed.
