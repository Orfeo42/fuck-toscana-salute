---
paths:
  - "deploy/**"
  - ".github/**"
  - "Dockerfile"
  - "compose.yaml"
  - "justfile"
---

# Deployment and chart

## Rules

- A chart change must keep the contract the cluster repo relies on: Secret name and keys, persistence names `data` and `pgdata`, Service names, ingress host value path. Change the cluster repo in step.

## Decisions

- **Deployment (2026-12-02).** The app runs on the owner's k3s home cluster, deployed by Flux from a separate private repo. When a GitHub release is published, CI (`.github/workflows/publish.yml`) publishes the amd64 image `ghcr.io/orfeo42/fuck-toscana-salute:<version>` and the Helm chart `oci://ghcr.io/orfeo42/charts/fuck-toscana-salute:<version>` with the same version, taken from the release tag `vX.Y.Z` without the `v`. The chart lives in `deploy/chart/` (bjw-s common library) and expects an existing Secret `fuck-toscana-salute-secrets` with keys `secret-key` and `db-password`. The deployed version is pinned in the cluster repo. `compose.yaml` stays for running locally on 127.0.0.1.
