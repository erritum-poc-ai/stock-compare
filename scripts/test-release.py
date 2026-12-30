"""Exercise the checked-in policy against synthetic workflow inputs on Linux CI."""
import json
import os
from pathlib import Path
import runpy
import subprocess
import tempfile

policy = runpy.run_path("scripts/image-inputs.py")
docker = Path("apps/api/Dockerfile").read_text()
for ref in ("FRONTEND", "NODE"):
    try:
        policy["verify"](docker.replace(policy[ref], "mutable:latest"), policy["NODE"])
    except ValueError:
        continue
    raise AssertionError("mutable input accepted")

workflows = Path(".github/workflows")
auto = (workflows / "dependabot-auto-merge.yml").read_text()
guard = auto[auto.index("if ! jq"):auto.index("commits=$(gh")]
for filename, accepted in (("pnpm-lock.yaml", True), ("apps/api/Dockerfile", False),
                           (".github/workflows/ci.yml", False), ("scripts/setup.sh", False)):
    result = subprocess.check_output(
        ["bash", "-ec", guard + "echo eligible"], text=True,
        env=dict(os.environ, count="1", files=json.dumps([[dict(filename=filename, status="modified")]])))
    assert ("eligible" in result) == accepted

publish = (workflows / "publish-ghcr-images.yml").read_text()
check = next(line for line in publish.splitlines() if "git ls-remote" in line)
with tempfile.TemporaryDirectory() as directory:
    for current in ("a"*40, "b"*40):
        result = subprocess.run(["bash", "-ec", 'git() { echo -e "$CURRENT\\trefs/heads/main"; }\n'+check],
                                cwd=directory, env=dict(os.environ, CURRENT=current, GITHUB_SHA="a"*40))
        assert (result.returncode == 0) == (current == "a"*40)
