"""Review changes to this allowlist together with Dockerfiles."""
import re
from pathlib import Path

FRONTEND, NODE, NGINX = (
    "docker/dockerfile:1@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183",
    "node:26.15.1-bookworm-slim@sha256:91800df00693b328158b9ed5ed77eb28d63afdba500fed37789eed57dc17e214",
    "nginxinc/nginx-unprivileged:1.30.6-alpine@sha256:f5116ed4606f3eb015dd4a8e28cb9b351476dc0ad4bc6e9f93b19cec130cdf03",
)

def verify(text, runtime):
    lines = text.splitlines()
    stages = [line.split()[1] for line in lines if re.match(r"^\s*from\s+", line, re.I)]
    if lines[0] != "# syntax=" + FRONTEND or stages != [NODE, runtime]:
        raise ValueError("Docker input requires explicit digest review")

for app, runtime in (("api", NODE), ("client", NGINX)):
    verify(Path(f"apps/{app}/Dockerfile").read_text(), runtime)
