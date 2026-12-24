# ShopSphere | AWS DevOps lab

A private three-tier demo shop on single-node K3s. Jenkins tests and publishes containers. A reviewed Git change selects the release, and Argo CD syncs it manually. The lab uses local PostgreSQL with a persistent volume. The optional RDS configuration is separate.

## Working deployment

![ShopSphere live storefront, captured after the Kubernetes rollout on 24 December 2026](docs/evidence/shopsphere-live.webp)

| Verified milestone | Result |
|---|---|
| Jenkins CI/CD + SonarQube | Successful build; Quality Gate OK |
| Frontend tests | 7 passed; 100% line coverage for the frontend app |
| Image delivery | Both ECR images published and promoted |
| Argo CD + Kubernetes | Synced and Healthy; frontend 2/2, backend 1/1 ready |
| Kafka lab | Broker and exporter running; Grafana reported 1 broker and 1 topic partition |

[View deployment evidence, selected Jenkins console output and real troubleshooting notes →](docs/evidence/README.md)

The screenshot and results are point-in-time evidence from a private EC2 lab (24 December 2026), not a public live endpoint or production SLA.

## Architecture

```mermaid
flowchart TD
    Browser["Browser over SSH"] --> Traefik
    Traefik --> Web["Nginx and React"]
    Web -->|/api/| API["FastAPI"]
    API --> DB["PostgreSQL 16"]
    DB --> PVC["postgres-pvc"]
    HPA["CPU autoscaler, 1 to 3 replicas"] --> API
    K3s["K3s metrics and exporters"] --> Prometheus
    Prometheus --> Grafana
    Prometheus --> Alertmanager
    Alertmanager --> Slack
```

## Release workflow

1. [Jenkins](Jenkinsfile) checks out a trusted main revision, validates the Helm chart and Terraform, runs Trivy and waits for the SonarQube quality gate.
2. The [build script](ops/build.sh) builds and scans both images, then tests an order in an isolated Compose stack. Publishing to ECR requires main and `PUBLISH=true`.
3. Promote both image tags through a pull request against [Helm values](helm/shopsphere/values.yaml). The tag identifies the original **build commit**. The promotion commit has a different SHA.
4. Review the [Argo CD application](ops/argocd/application.yaml) diff and sync manually. Verify both rollouts, API health and stored order totals. See the [operations guide](ops/README.md) for rollback.

## Lab exercises

| Exercise | Evidence |
|---|---|
| Autoscaling | The backend scaled from 1 to 3 replicas under test traffic and returned to 1. |
| Recovery | An isolated restore matched 3 products, 7 orders and ₹28,487 in order totals at the time of the test. |
| Alerting | Scaling a separate demo deployment to zero and restoring it produced firing and resolved Slack notifications. |
| Networking | [Terraform](infra/network) created two private subnets, a local route table and two associations. A second plan showed no changes. |

Use the [monitoring configuration](ops/monitoring) for the dashboard and optional Slack alerts. The [RDS module](infra/rds) provisions billable resources only when applied. A migration requires separate data verification and a planned cutover.

## Optional Kafka lab

Deploy a separate, private single-broker KRaft Kafka application with a read-only UI, exporter, and Grafana metrics. See [Kafka operations and practice](ops/kafka/README.md) for capacity checks, image scans, manual Argo CD sync and synthetic order events. Checkout remains independent of Kafka until a later transactional outbox integration.

## Run locally with Docker Compose

Run `sh start.sh` from this directory on Ubuntu with Docker Engine, Docker Compose v2, curl and OpenSSL. Keep the generated .env private and retain it with the database volume.

Open http://127.0.0.1:8081 on the host or forward that port through SSH. Nginx serves React and proxies /api/ to FastAPI. Only Nginx publishes a host port. PostgreSQL stores the catalog and demo orders on a named volume.

## Verify
```sh
curl -fsS http://127.0.0.1:8081/api/products
curl -fsS -H 'Content-Type: application/json' -d '{"items":[1,2]}' http://127.0.0.1:8081/api/orders
docker compose exec db psql -U postgres -d shop -c 'SELECT * FROM orders ORDER BY id DESC LIMIT 5'
```
The example creates a ₹4798 order. No payment is taken.

Use `docker compose logs --tail=60` for diagnostics. Stop with `docker compose down`, which retains the named volume. Restart with `sh start.sh`.

This local training build uses a database admin account, has no login and accepts anonymous demo orders. Keep it private. Use a restricted database role, authentication and HTTPS before public deployment.
