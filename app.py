"""
app.py — Standalone Python Backend Entrypoint (Flask / Stdlib HTTP)
===================================================================
Provides a standalone Python API server for university demonstration alongside
the integrated Node/Express runtime (`server.ts`). Uses Flask when installed or
falls back seamlessly to Python's standard library `http.server`.
"""

import json
from typing import Any, Dict

from python_bridge import (
    handle_get_levels,
    handle_solve,
    handle_hint,
    handle_save_progress,
    handle_save_challenge,
    handle_benchmark,
    handle_benchmarks_get,
    handle_benchmarks_csv,
    handle_reset_progress,
)

try:
    from flask import Flask, jsonify, request, Response

    app = Flask(__name__)

    @app.get("/api/levels")
    def api_levels():
        return jsonify(handle_get_levels({}))

    @app.post("/api/solve")
    def api_solve():
        return jsonify(handle_solve(request.get_json(force=True) or {}))

    @app.post("/api/hint")
    def api_hint():
        return jsonify(handle_hint(request.get_json(force=True) or {}))

    @app.post("/api/progress")
    def api_progress():
        return jsonify(handle_save_progress(request.get_json(force=True) or {}))

    @app.post("/api/progress/reset")
    def api_progress_reset():
        return jsonify(handle_reset_progress({}))

    @app.post("/api/challenge")
    def api_challenge():
        return jsonify(handle_save_challenge(request.get_json(force=True) or {}))

    @app.post("/api/benchmark")
    def api_benchmark():
        return jsonify(handle_benchmark(request.get_json(force=True) or {}))

    @app.get("/api/benchmarks")
    def api_benchmarks():
        return jsonify(handle_benchmarks_get({}))

    @app.get("/api/benchmarks/csv")
    def api_benchmarks_csv():
        csv_text = handle_benchmarks_csv({})["csv"]
        return Response(
            csv_text,
            mimetype="text/csv",
            headers={"Content-Disposition": "attachment; filename=sokoban_astar_vs_idastar.csv"},
        )

    def run_standalone(port: int = 5000) -> None:
        app.run(host="0.0.0.0", port=port, debug=False)

except ImportError:
    from http.server import BaseHTTPRequestHandler, HTTPServer

    class _StdlibHandler(BaseHTTPRequestHandler):
        def _send_json(self, code: int, data: Dict[str, Any]) -> None:
            body = json.dumps(data).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self) -> None:
            if self.path == "/api/levels":
                self._send_json(200, handle_get_levels({}))
            elif self.path == "/api/benchmarks":
                self._send_json(200, handle_benchmarks_get({}))
            elif self.path == "/api/benchmarks/csv":
                csv_bytes = handle_benchmarks_csv({})["csv"].encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "text/csv")
                self.send_header("Content-Length", str(len(csv_bytes)))
                self.end_headers()
                self.wfile.write(csv_bytes)
            else:
                self._send_json(404, {"error": "Not found"})

        def do_POST(self) -> None:
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(length).decode("utf-8") if length > 0 else "{}"
            payload = json.loads(raw)
            routes = {
                "/api/solve": handle_solve,
                "/api/hint": handle_hint,
                "/api/progress": handle_save_progress,
                "/api/progress/reset": handle_reset_progress,
                "/api/challenge": handle_save_challenge,
                "/api/benchmark": handle_benchmark,
            }
            handler = routes.get(self.path)
            if handler is None:
                self._send_json(404, {"error": "Not found"})
                return
            self._send_json(200, handler(payload))

    def run_standalone(port: int = 5000) -> None:
        server = HTTPServer(("0.0.0.0", port), _StdlibHandler)
        print(f"Sokoban Python API listening on http://0.0.0.0:{port}")
        server.serve_forever()


if __name__ == "__main__":
    run_standalone()
