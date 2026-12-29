#!/usr/bin/env python3
"""
Leetify Local Companion Runner (zero third-party dependencies).
Compiles code once per run and executes split test cases locally in milliseconds.

Usage:
    python3 runner/leetify_runner.py [--port 27121]
"""

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

CUSTOM_PYTHON = None


def resolve_python_interpreter(language):
    if language == "pypy3":
        pypy = shutil.which("pypy3")
        if pypy:
            return pypy
    if CUSTOM_PYTHON:
        return CUSTOM_PYTHON
    return sys.executable or shutil.which("python3") or shutil.which("python")


def detect_compilers():
    cpp = shutil.which("g++") or shutil.which("clang++")
    py3 = resolve_python_interpreter("python3")
    pypy3 = shutil.which("pypy3")
    javac = shutil.which("javac")
    java = shutil.which("java")
    node = shutil.which("node")
    rustc = shutil.which("rustc")
    go = shutil.which("go")
    return {
        "cpp20": bool(cpp),
        "cpp23": bool(cpp),
        "cpp17": bool(cpp),
        "python3": bool(py3),
        "pypy3": bool(pypy3 or py3),
        "java": bool(javac and java),
        "javascript": bool(node),
        "rust": bool(rustc),
        "go": bool(go),
    }


def compile_and_prepare(tmpdir, language, code):
    """Returns (run_cmd_list, compile_error_str_or_None)."""
    if language in ("cpp20", "cpp23", "cpp17"):
        compiler = shutil.which("g++") or shutil.which("clang++")
        if not compiler:
            return None, "Neither g++ nor clang++ was found on PATH."
        std_flag = "-std=c++23" if language == "cpp23" else "-std=c++17" if language == "cpp17" else "-std=c++20"
        src = os.path.join(tmpdir, "main.cpp")
        exe = os.path.join(tmpdir, "main.exe" if os.name == "nt" else "main")
        with open(src, "w", encoding="utf-8") as f:
            f.write(code)
        proc = subprocess.run(
            [compiler, std_flag, "-O2", src, "-o", exe],
            capture_output=True,
            text=True,
            timeout=20,
        )
        if proc.returncode != 0:
            return None, (proc.stderr or proc.stdout or "C++ compilation failed")
        return [exe], None

    if language in ("python3", "pypy3"):
        interp = resolve_python_interpreter(language)
        if not interp:
            return None, "python3 was not found on PATH."
        src = os.path.join(tmpdir, "main.py")
        with open(src, "w", encoding="utf-8") as f:
            f.write(code)
        return [interp, src], None

    if language == "javascript":
        node = shutil.which("node")
        if not node:
            return None, "node was not found on PATH."
        src = os.path.join(tmpdir, "main.js")
        with open(src, "w", encoding="utf-8") as f:
            f.write(code)
        return [node, src], None

    if language == "java":
        javac = shutil.which("javac")
        java = shutil.which("java")
        if not javac or not java:
            return None, "javac/java was not found on PATH."
        src = os.path.join(tmpdir, "Main.java")
        with open(src, "w", encoding="utf-8") as f:
            f.write(code)
        proc = subprocess.run(
            [javac, src],
            cwd=tmpdir,
            capture_output=True,
            text=True,
            timeout=20,
        )
        if proc.returncode != 0:
            return None, (proc.stderr or proc.stdout or "Java compilation failed")
        return [java, "-cp", tmpdir, "Main"], None

    if language == "rust":
        rustc = shutil.which("rustc")
        if not rustc:
            return None, "rustc was not found on PATH."
        src = os.path.join(tmpdir, "main.rs")
        exe = os.path.join(tmpdir, "main.exe" if os.name == "nt" else "main")
        with open(src, "w", encoding="utf-8") as f:
            f.write(code)
        proc = subprocess.run(
            [rustc, "-O", src, "-o", exe],
            capture_output=True,
            text=True,
            timeout=30,
        )
        if proc.returncode != 0:
            return None, (proc.stderr or proc.stdout or "Rust compilation failed")
        return [exe], None

    if language == "go":
        go = shutil.which("go")
        if not go:
            return None, "go was not found on PATH."
        src = os.path.join(tmpdir, "main.go")
        exe = os.path.join(tmpdir, "main.exe" if os.name == "nt" else "main")
        with open(src, "w", encoding="utf-8") as f:
            f.write(code)
        proc = subprocess.run(
            [go, "build", "-o", exe, src],
            cwd=tmpdir,
            capture_output=True,
            text=True,
            timeout=30,
        )
        if proc.returncode != 0:
            return None, (proc.stderr or proc.stdout or "Go compilation failed")
        return [exe], None

    return None, f"Unsupported language: {language}"


def run_batch(language, code, inputs, timeout_sec=3.0):
    with tempfile.TemporaryDirectory(prefix="leetify_") as tmpdir:
        try:
            cmd, compile_err = compile_and_prepare(tmpdir, language, code)
        except subprocess.TimeoutExpired:
            return [{"status": "CE", "compileError": "Compilation timed out."}]

        if compile_err:
            return [{"status": "CE", "compileError": compile_err} for _ in inputs]

        results = []
        for stdin_data in inputs:
            t0 = time.perf_counter()
            try:
                proc = subprocess.run(
                    cmd,
                    input=stdin_data,
                    capture_output=True,
                    text=True,
                    timeout=timeout_sec,
                    cwd=tmpdir,
                )
                elapsed_ms = max(1, round((time.perf_counter() - t0) * 1000))
                if proc.returncode != 0:
                    results.append(
                        {
                            "status": "RTE",
                            "stdout": proc.stdout,
                            "stderr": proc.stderr or f"Exited with code {proc.returncode}",
                            "timeMs": elapsed_ms,
                            "exitCode": proc.returncode,
                        }
                    )
                else:
                    results.append(
                        {
                            "status": "OK",
                            "stdout": proc.stdout,
                            "stderr": proc.stderr,
                            "timeMs": elapsed_ms,
                            "exitCode": 0,
                        }
                    )
            except subprocess.TimeoutExpired as exc:
                elapsed_ms = round((time.perf_counter() - t0) * 1000)
                results.append(
                    {
                        "status": "TLE",
                        "stdout": exc.stdout.decode() if isinstance(exc.stdout, bytes) else (exc.stdout or ""),
                        "stderr": f"Time Limit Exceeded ({timeout_sec}s)",
                        "timeMs": elapsed_ms,
                        "exitCode": 124,
                    }
                )
        return results


class Handler(BaseHTTPRequestHandler):
    def _send_json(self, code, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self._send_json(200, {"ok": True})

    def do_GET(self):
        if self.path == "/health":
            self._send_json(200, {"ok": True, "compilers": detect_compilers()})
        else:
            self._send_json(404, {"ok": False, "error": "Not found"})

    def do_POST(self):
        if self.path != "/run":
            self._send_json(404, {"ok": False, "error": "Not found"})
            return

        try:
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(length)
            data = json.loads(raw.decode("utf-8"))
            language = data.get("language", "cpp20")
            code = data.get("code", "")
            inputs = data.get("inputs", [""])
            timeout_sec = float(data.get("timeoutSec", 3.0))
            results = run_batch(language, code, inputs, timeout_sec=timeout_sec)
            self._send_json(200, {"ok": True, "results": results})
        except Exception as exc:
            self._send_json(400, {"ok": False, "error": str(exc)})

    def log_message(self, fmt, *args):
        # Keep terminal clean unless debugging
        pass


def main():
    global CUSTOM_PYTHON
    parser = argparse.ArgumentParser(description="Leetify Local Companion Runner")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=27121)
    parser.add_argument("--python", default=None, help="Path to Python interpreter to use for python3/pypy3")
    args = parser.parse_args()
    CUSTOM_PYTHON = args.python

    compilers = detect_compilers()
    available = [k for k, v in compilers.items() if v]
    print(f"Leetify Local Runner listening on http://{args.host}:{args.port}")
    print(f"Detected toolchains: {', '.join(available) if available else 'none'}")

    server = ThreadingHTTPServer((args.host, args.port), Handler)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down Leetify Local Runner.")
        server.server_close()


if __name__ == "__main__":
    main()
