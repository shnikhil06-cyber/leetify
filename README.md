# Leetify — LeetCode UI for Codeforces

A Chrome Extension (Manifest V3) that transforms the entire Codeforces website into a LeetCode-style dark/light UI, converts problem pages into a split workspace, automatically splits bundled multi-test-case examples (`t = 7`, etc.) into separate per-case **Input** & **Output** cards, and runs or submits your code directly.

## Features

- **Site-Wide LeetCode Theme & Navigation**
  - Unified LeetCode top navigation bar across Codeforces (`Explore`, `Problems`, `Contests`, `Submissions`, `Discuss`, `Rating`, `Gym`, `Edu`) with quick problem jump (`2044B`, `@handle`, or search), Dark & Light theme toggle, and 1-click **Classic CF** fallback.
  - Enhanced LeetCode-style **Problemset** filters (Easy / Medium / Hard, Solved / Todo, spoiler-free tag toggle), **Contests** cards, **Contest Dashboard** with live countdown timer, and **Submissions** verdict pills.
- **LeetCode-Style Split Problem Workspace**
  - Resizable **Description / Submissions / Links** pane on the left + **Code Editor** and **Testcase / Test Result** console on the right.
  - **Dark & Light themes**, rating difficulty pills (`Easy` / `Medium` / `Hard`), live contest countdown timer in the top bar, spoiler-protected Topics tags, MathJax rendering preserved, and instant 1-click toggle back to **Classic CF** UI.
- **Smart Multi-Test-Case Splitter**
  - Automatically splits Codeforces samples with `t` test cases (using Codeforces `.test-example-line-*` markers + structural input/output parsing heuristics for fixed lines, arrays of length `n`, grids, graphs `n m`, trees `n-1`, queries, and `YES`/`NO` or `k`-prefixed outputs).
  - Displays each test case (`Case 1` ... `Case 7`) as its own card with separate **Input**, **Output**, **Copy**, **Inspect**, and **Run** buttons — plus a **Raw** toggle anytime.
- **Testcase Console & Multi-Backend Execution**
  - Add custom test cases, edit inputs/outputs, and auto-wrap single cases with `t = 1` when running solutions written with `cin >> t`.
  - Supports **5 execution engines** (`Auto` chooses the fastest available):
    1. **Local Runner** (`runner/leetify_runner.py`) — compiles once and runs all test cases locally in milliseconds.
    2. **Browser JS Sandbox** — instant offline JavaScript execution with Node-style `fs.readFileSync(0, 'utf8')` and `readline()`.
    3. **Codeforces Custom Test** — runs inside your logged-in Codeforces session with exact Codeforces compilers.
    4. **Judge0 CE**, **Wandbox**, and **Compiler Explorer (Godbolt)** cloud fallbacks.
- **Direct Codeforces Submission**
  - Submit directly from the workspace toolbar (`Cmd/Ctrl + Shift + Enter`) and inspect past submissions inside the **Submissions** tab.

## Installation (Chrome / Edge / Brave)

1. Open `chrome://extensions`
2. Enable **Developer mode** (top-right toggle)
3. Click **Load unpacked** and select the cloned `leetify` repository folder
4. Open any Codeforces problem page (e.g., `https://codeforces.com/problemset/problem/...` or `https://codeforces.com/contest/.../problem/...`)

## Optional: Fast Local Runner

For instant offline C++ / Python / Java / Node / Rust / Go test execution:

```bash
python3 runner/leetify_runner.py
```

The extension automatically detects the running server at `http://127.0.0.1:27121`.

## Keyboard Shortcuts

- `Cmd/Ctrl + Enter` — Run all test cases
- `Cmd/Ctrl + Shift + Enter` — Submit solution to Codeforces
- `Cmd/Ctrl + /` — Toggle line comments
- `Tab` / `Shift + Tab` — Indent / dedent selection

## Running Automated Tests

```bash
node --test tests/*.test.mjs
```
