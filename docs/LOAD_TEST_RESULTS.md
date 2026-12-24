# RepoMind load-smoke evidence

**Endpoint:** `https://repomind-demo-anubhav.eastus.cloudapp.azure.com/api/v1/health`  
**Date:** 2026-12-22  
**Purpose:** small public smoke test; this is not a production capacity claim.

## Results

- 50 requests, 20 concurrent workers: **50/50 HTTP 200**, 0 failures; median latency
  4,937 ms, p95 7,223 ms, maximum 7,934 ms.
- 10 sequential requests: **10/10 HTTP 200**; median latency 936 ms.

The service is functionally available, but the concurrency result is not yet an
acceptable production latency baseline. The difference suggests connection/proxy or
resource contention under concurrent public requests. Before organizational rollout,
repeat this test from a controlled network, capture backend timing and proxy timing,
and tune/scale the deployment until an agreed p95 target is met.

This evidence does not qualify indexing, graph rendering, report generation, or Docker
verification capacity; those require separate scenario-specific load tests.

## Readiness probe coalescing

GitHub `main` now shares Neo4j, Docker runner, and FAISS readiness results for two seconds across concurrent health and capabilities requests. The database probe still runs for each health request, and each response receives a fresh timestamp. A local concurrency regression test verifies that 12 simultaneous requests invoke each shared service probe once. This is a contention reduction, not a measured hosted latency improvement; repeat the Azure smoke test after deployment before claiming an improvement.
