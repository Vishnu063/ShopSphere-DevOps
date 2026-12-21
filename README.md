# ShopSphere · first deployment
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

## Kubernetes and delivery

Start with the [operations guide](ops/README.md). It covers validation, Helm ownership, Jenkins, SonarQube, Trivy, monitoring, optional RDS and manual Argo CD promotion. The existing Compose demo remains independent.
