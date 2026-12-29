#!/usr/bin/env python3
"""Integration tests for runner/leetify_runner.py."""

import json
import threading
import unittest
import urllib.request
from http.server import ThreadingHTTPServer
import sys
import os

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "runner")))
import leetify_runner


class TestLocalRunner(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), leetify_runner.Handler)
        cls.port = cls.server.server_address[1]
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def _get(self, path):
        with urllib.request.urlopen(f"http://127.0.0.1:{self.port}{path}") as resp:
            return json.loads(resp.read().decode("utf-8"))

    def _post(self, path, payload):
        req = urllib.request.Request(
            f"http://127.0.0.1:{self.port}{path}",
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
        )
        with urllib.request.urlopen(req) as resp:
            return json.loads(resp.read().decode("utf-8"))

    def test_health(self):
        res = self._get("/health")
        self.assertTrue(res["ok"])
        self.assertIn("python3", res["compilers"])
        self.assertTrue(res["compilers"]["python3"])

    def test_python_7_split_cases(self):
        code = "t = int(input())\nfor _ in range(t):\n    n = int(input())\n    arr = list(map(int, input().split()))\n    print(sum(arr))\n"
        inputs = [
            "1\n3\n1 2 3\n",
            "1\n1\n9\n",
            "1\n4\n5 5 5 5\n",
            "1\n2\n10 20\n",
            "1\n5\n1 3 5 7 9\n",
            "1\n3\n0 0 1\n",
            "1\n2\n4 8\n",
        ]
        res = self._post("/run", {"language": "python3", "code": code, "inputs": inputs})
        self.assertTrue(res["ok"])
        outputs = [r["stdout"].strip() for r in res["results"]]
        self.assertEqual(outputs, ["6", "9", "20", "30", "25", "1", "12"])

    def test_javascript_execution(self):
        compilers = leetify_runner.detect_compilers()
        if not compilers["javascript"]:
            self.skipTest("node not available")
        code = "const fs = require('fs'); const s = fs.readFileSync(0,'utf8').trim().split(/\\s+/).map(Number); console.log(s[1] + s[2]);"
        res = self._post("/run", {"language": "javascript", "code": code, "inputs": ["1 10 20\n"]})
        self.assertTrue(res["ok"])
        self.assertEqual(res["results"][0]["stdout"].strip(), "30")

    def test_cpp_execution_and_compile_error(self):
        compilers = leetify_runner.detect_compilers()
        if not compilers["cpp20"]:
            self.skipTest("g++/clang++ not available")
        code = "#include <iostream>\nint main(){int t,a,b;std::cin>>t;while(t--){std::cin>>a>>b;std::cout<<a+b<<\"\\n\";}}"
        res = self._post("/run", {"language": "cpp20", "code": code, "inputs": ["1\n2 3\n", "1\n10 15\n"]})
        self.assertTrue(res["ok"])
        self.assertEqual([r["stdout"].strip() for r in res["results"]], ["5", "25"])

        ce_res = self._post("/run", {"language": "cpp20", "code": "int main(){ broken syntax", "inputs": ["1\n"]})
        self.assertEqual(ce_res["results"][0]["status"], "CE")


if __name__ == "__main__":
    unittest.main()
