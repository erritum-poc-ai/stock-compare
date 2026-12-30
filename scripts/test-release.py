"""Exercise the checked-in policy against synthetic workflow inputs on Linux CI."""
import os
from pathlib import Path
import runpy
import subprocess
import tempfile
import textwrap

policy = runpy.run_path("scripts/image-inputs.py")
docker = Path("apps/api/Dockerfile").read_text()
for ref in ("FRONTEND", "NODE"):
    try:
        policy["verify"](docker.replace(policy[ref], "mutable:latest"), policy["NODE"])
    except ValueError:
        continue
    raise AssertionError("mutable input accepted")

workflows = Path(".github/workflows")
assert not (workflows / "dependabot-auto-merge.yml").exists()
for workflow in workflows.glob("*.yml"):
    assert "gh pr merge --auto" not in workflow.read_text()

publish = (workflows / "publish-ghcr-images.yml").read_text()
check = next(line for line in publish.splitlines() if "git ls-remote" in line)
with tempfile.TemporaryDirectory() as directory:
    for current in ("a"*40, "b"*40):
        result = subprocess.run(["bash", "-ec", 'git() { echo -e "$CURRENT\\trefs/heads/main"; }\n'+check],
                                cwd=directory, env=dict(os.environ, CURRENT=current, GITHUB_SHA="a"*40))
        assert (result.returncode == 0) == (current == "a"*40)

# Exercise the actual Docker helper with a fake token and no registry access.
setup = publish[publish.index("          token=$GH_TOKEN"):publish.index("          short_sha=")]
assert "docker login" not in publish
with tempfile.TemporaryDirectory() as directory:
    subprocess.run(["bash", "-euc", textwrap.dedent(setup) + """
        test -z "${GH_TOKEN:-}"
        docker() {
            test "$1" = --config
            test "$2" = "$auth_dir"
            test "$3" = push
            jq -e '.credHelpers["ghcr.io"] == "job-ghcr"' "$2/config.json" >/dev/null
            printf ghcr.io | docker-credential-job-ghcr get |
                jq -e '.Username == "test" and .Secret == "fixture"' >/dev/null
            if printf other.example | docker-credential-job-ghcr get; then exit 1; fi
            if grep -rF fixture "$auth_dir"; then exit 1; fi
        }
        set -o pipefail
        push_image ghcr.io/example/image
    """], check=True, env={"PATH": os.environ["PATH"], "GITHUB_ACTOR": "test",
                           "GH_TOKEN": "fixture", "RUNNER_TEMP": directory})
    assert not list(Path(directory).iterdir())
