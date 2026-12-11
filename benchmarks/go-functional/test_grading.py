import tempfile
import unittest

from grade import Runner


class FunctionalGrading(unittest.TestCase):
    def test_equivalent_insertions_and_negative_controls(self):
        row = {
            "left": "package main\nfunc abs(n int) int {\n",
            "right": "\n}\n",
            "tests": 'package main\nimport "testing"\nfunc TestAbs(t *testing.T){for _,n:=range []int{-7,0,8}{v:=abs(n);if v<0 || (v!=n && v!=-n){t.Fatal(n,v)}}}',
        }
        with tempfile.TemporaryDirectory() as directory:
            runner = Runner(directory)
            for insertion, want in (
                ("if n<0 {return -n}; return n", "testsPassed"),
                ("if n>=0 {return n}; return 0-n", "testsPassed"),
                ("return n", "testsFailed"),
                ("return unknown(n)", "buildFailed"),
                ("for {}", "unverified"),
            ):
                with self.subTest(insertion=insertion):
                    self.assertEqual(runner.test(row, insertion), want)


if __name__ == "__main__":
    unittest.main()
