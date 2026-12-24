# ShopSphere | Deployment evidence

**Captured:** 24 December 2026 · EC2 / K3s learning lab

These are selected observations from the lab owner's actual Jenkins console output, Kubernetes terminal output, and storefront capture. They are point-in-time records, not a live uptime monitor or a claim of a production-grade SLA. Browser chrome was cropped from the original screenshot to avoid exposing unrelated tabs. Private registry addresses, IP addresses and credentials are excluded.

## 1. Running storefront

![Live ShopSphere storefront after the release rollout](shopsphere-live.webp)

The screenshot shows the redesigned React storefront served through the private Kubernetes port-forward and SSH tunnel. The new heading, product imagery, catalog filters, price-sort control and three-product catalog are visible.

Release trail: [storefront redesign PR #8](https://github.com/Vishnu063/ShopSphere-DevOps/pull/8) → [build commit b76dcc596699](https://github.com/Vishnu063/ShopSphere-DevOps/commit/b76dcc5966990cb120e43e6ef6e8103d505dcf9b) → [Helm image promotion PR #9](https://github.com/Vishnu063/ShopSphere-DevOps/pull/9).

## 2. CI/CD and security gates

[Selected Jenkins console excerpts](jenkins-excerpts.txt) from the successful build of `b76dcc5966990cb120e43e6ef6e8103d505dcf9b`.

| Check | Observed result |
|---|---|
| Helm | 1 chart linted, 0 failed |
| Terraform | Both configurations validated |
| Trivy | Source and image scan stages passed the configured HIGH/CRITICAL gate |
| Vitest | 7 of 7 frontend tests passed |
| Coverage | 95.14% statements, 93.05% branches, 100% functions, 100% lines (frontend app only) |
| SonarQube | Quality Gate OK |
| Compose smoke test | Database, API and web containers all healthy; pipeline completed its isolated test |
| AWS ECR | Both backend and frontend images published with tag `b76dcc596699` |
| Jenkins | `Finished: SUCCESS` |

Trivy findings are scoped to the scan settings and vulnerability database at that time. This does not mean the entire application is vulnerability-free.

## 3. GitOps delivery and workload recovery

The operator promoted the two image tags through PR #9 and manually synchronized Argo CD. The following is a compact transcription of the reported state following the rollout (pod suffixes retained for traceability; IPs and registry omitted).

```text
$ kubectl get application shopsphere -n argocd
NAME         SYNC STATUS   HEALTH STATUS
shopsphere   Synced        Healthy

$ kubectl get pods -n shopsphere
NAME                        READY   STATUS    RESTARTS
backend-85c55cdbb4-pg9kf      1/1     Running   0
frontend-b4bd7cb64-dbjrt      1/1     Running   0
frontend-b4bd7cb64-xmjww      1/1     Running   0
postgres-0                  1/1     Running   10

Deployed image tags:
shopsphere-backend:b76dcc596699
shopsphere-frontend:b76dcc596699
```

Both frontend pods reported digest `sha256:91c6df1977222063be928d9ce77ee6fb16de0e7334646687f2ed777f1e06dea7`, matching Jenkins' frontend publication. The database restart count above is historical, not zeroed or hidden.

## 4. Kafka and observability

Kafka was deployed independently through [PR #10](https://github.com/Vishnu063/ShopSphere-DevOps/pull/10) and the [reduced-memory profile PR #11](https://github.com/Vishnu063/ShopSphere-DevOps/pull/11). The operator's Kubernetes output showed:

```text
NAME                              READY   STATUS    RESTARTS
kafka-0                           1/1     Running   0
kafka-exporter-6f9549fb76-bqd8l    1/1     Running   0
```

Reported Grafana observations:

| Metric | Observed |
|---|---:|
| Brokers | 1 |
| Topic partitions | 1 |

The Kafka dashboard draws from Kafka Exporter through Prometheus. The Kafka UI remains scaled to zero intentionally due to the available memory on the EC2 lab. Automatic real checkout events and measured consumer-lag recovery are **not yet evidenced**. We keep synthetic event testing separate from actual orders until the transactional outbox integration is complete.

## 5. Real troubleshooting notes

| Issue | Evidence-first investigation | Resolution and verification |
|---|---|---|
| Old storefront after successful deploy | Compared ECR image digest, running Kubernetes image tag, HTML title inside the frontend pod, and host port-forward response | Restarted the terminated frontend port-forward after rolling replacement. A cache-busting browser URL exposed the redesigned storefront, as captured above. |
| Kafka Argo CD sync failed | Application-controller logs returned `namespaces "shopsphere-kafka" not found`; monitoring resources in the existing monitoring namespace had already been created | Manually created the dedicated namespace, re-synchronized, and watched the broker and exporter become 1/1 Ready with zero restarts. |

## Reproduce the checks

```bash
kubectl get applications -n argocd
kubectl get pods -n shopsphere
kubectl get pods -n shopsphere-kafka
kubectl get deployments -n shopsphere \
  -o custom-columns='NAME:.metadata.name,IMAGE:.spec.template.spec.containers[*].image'
```

See [ShopSphere operations](../../ops/README.md) and [Kafka lab operations](../../ops/kafka/README.md) for the detailed workflows. The live demo is intentionally private; this page documents the deployment without exposing private infrastructure endpoints.
