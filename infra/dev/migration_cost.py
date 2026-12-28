"""Incremental Australia East estimates in AUD before tax. See MIGRATION.md."""
from argparse import ArgumentParser
from math import isfinite


def estimate(hours, active_hours, logs, processed, outbound, requests, operations):
    # Active hours count the two 0.25 vCPU / 0.5 GiB apps running together.
    if not all(isfinite(x) and x >= 0 for x in
               (hours, active_hours, logs, processed, outbound, requests, operations)):
        raise ValueError("Expected finite nonnegative quantities")
    if active_hours > hours:
        raise ValueError("Pair-active hours cannot exceed provisioned hours")
    return {
        "Load balancer and two IPs": hours * (0.0377 + 2 * 0.0075),
        "Active compute": active_hours * 3600 * (0.5 * 0.0000512 + 0.0000061),
        "Analytics logs": logs * 5.0328,
        "Load balancer data": processed * 0.0075,
        "Internet egress": outbound * 0.1808,
        "Requests": requests * 0.6027 / 1_000_000,
        "Vault operations": operations * 0.0452 / 10_000,
    }


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    for name, default in (("hours", 168), ("active-hours", 7), ("logs", 0.25),
                          ("processed", 2), ("outbound", 1), ("requests", 25000),
                          ("operations", 1000)):
        parser.add_argument("--" + name, type=float, default=default)
    try:
        costs = estimate(**vars(parser.parse_args()))
    except ValueError as error:
        parser.error(str(error))
    for label, amount in costs.items():
        print(f"{label:28} A${amount:8.4f}")
    print(f"{'Total before tax':28} A${sum(costs.values()):8.2f}")
