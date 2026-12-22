# ShopSphere operations

Run commands from the repository root. The lab uses K3s, namespace shopsphere and local PostgreSQL. Check helm/shopsphere/values.yaml for the intended image tags. Keep the demo private. The order API has no user authentication.

## 1. Preview changes

Use a clean checkout. Install Helm 4, Terraform 1.10+ and Python 3 with PyYAML. The script downloads the AWS provider and validates configuration without AWS credentials or applying infrastructure.

```bash
bash ops/check.sh
kubectl config current-context
kubectl -n shopsphere get deploy,sts,svc,hpa,ingress,pvc
kubectl -n shopsphere get secret ecr-secret postgres-secret
helm list -n shopsphere
helm template shopsphere helm/shopsphere -n shopsphere | kubectl diff -n shopsphere -f -
```

Diff exit 1 means changes. Higher values indicate an error. Review all ten objects. Check selectors, image versions and the bound postgres-pvc. The chart references existing Secrets and PVC. Never commit their contents. The config checksum annotations roll application Pods when their ConfigMaps change. Check that ECR credentials are current before any rollout.

## 2. Choose one owner

Existing kubectl resources can conflict with a first Helm install. Do not delete the namespace, database or PVC. Save a private backup first, test restoring it separately and check that no other release owns these names.

```bash
umask 077
backup=$(mktemp "$HOME/shopsphere-XXXXXXXX.dump")
kubectl -n shopsphere exec postgres-0 -- pg_dump -U postgres -d shop -Fc > "$backup"
pg_restore --list "$backup" | head
```

Use a PostgreSQL 16 or newer client. Keep a protected copy off the instance. For standalone Helm ownership only, preview adoption on a cluster you control after inspecting the diff.

```bash
helm upgrade --install shopsphere helm/shopsphere -n shopsphere --take-ownership --dry-run=server
```

Only after reviewing the preview, omit the dry-run flag and add --wait --timeout 5m for the initial adoption. Omit --take-ownership on later upgrades. Verify the app after each rollout. Helm uninstall would remove managed resources. If you choose Argo CD instead, skip Helm adoption.

## 3. Jenkins builds and scans

Use a trusted main-only Multibranch Pipeline with Jenkinsfile at the root. Do not give pull requests or forks access to the build agent or its AWS role. Use a dedicated Linux agent labelled shopsphere with Docker, Compose 2.24.4+ for !override, Bash, Git, OpenSSL, AWS CLI, Trivy, sonar-scanner and the validation tools above. Avoid sharing the small K3s node with Jenkins and SonarQube.


The job validates templates and Terraform, scans source with Trivy, checks the SonarQube gate, builds both images, blocks fixable HIGH/CRITICAL image findings and tests a ₹4,798 order through Nginx against an isolated temporary database. Only the temporary Compose project and its test volume are removed. Run bash ops/build.sh to repeat just the Docker test and image scans.

Publishing defaults off. PUBLISH=true on main requires ECR login plus push rights restricted to the two existing Mumbai repositories. Tag names are the first 12 commit characters. Promote only after both pushes succeed. In a reviewed Git change set frontend.image.tag and backend.image.tag to the printed tag in helm/shopsphere/values.yaml. Confirm the repository account matches the build role. The job never writes to the cluster. Renew ecr-secret before pulls if using a temporary token.

### SonarQube callback to Jenkins

The Jenkins scanner uses the **SonarQube** server entry at `http://sonarqube:9000` on `jenkins-ci`. Keep the analysis token in Jenkins credentials and use project key `shopsphere`. The return webhook uses a separate internal Docker network because the Jenkins address on `jenkins-ci` can change after a restart.

| Setting | Lab value |
| --- | --- |
| Docker network | `webhook-net` (internal) |
| Jenkins | `192.168.247.10` |
| SonarQube | `192.168.247.11` |
| SonarQube allowed address | `192.168.247.10` |
| Jenkins webhook URL | `http://192.168.247.10:8080/sonarqube-webhook/` |

**On the EC2 Docker host**, check the existing network first. Keep both containers attached to `jenkins-ci`. If the static addresses already match, skip the setup commands.

```bash
docker network inspect webhook-net --format '{{.Internal}} {{json .IPAM.Config}} {{range .Containers}}{{println .Name .IPv4Address}}{{end}}'
```

For a fresh setup, check that the subnet is unused by Docker, the host and any connected networks. Reserve the upper half for dynamic assignments. If recreating a container, rerun only its missing connection command.

```bash
docker network create --internal --subnet=192.168.247.0/24 --ip-range=192.168.247.128/25 webhook-net
docker network connect --ip 192.168.247.10 webhook-net jenkins
docker network connect --ip 192.168.247.11 webhook-net sonarqube
```

**In SonarQube**, open Administration → Configuration → General Settings → Security → Webhooks. Keep local webhook validation enabled. Add the single Jenkins address above to Allowed addresses. Remove an old Jenkins entry only if no other webhook needs it. Under Administration → Configuration → Webhooks, edit the existing global Jenkins webhook. Use the URL above including the trailing slash. Avoid creating a duplicate project webhook. These settings live in SonarQube and must be applied separately from Git.

**Verify delivery**

1. From EC2, check the route from the SonarQube network namespace. HTTP 200 confirms login-page connectivity only.
2. Run the Jenkins main build with `PUBLISH=false`. The Jenkinsfile waits up to ten minutes for the quality gate.
3. Open the Jenkins webhook's recent deliveries in SonarQube. Match the task ID and revision to that build and check for HTTP 200. Check the gate result and final build status separately.
4. If delivery reports an invalid private address, compare the configured URL, allowed address and live network assignments. If the connection is refused, check Jenkins readiness and port 8080.

```bash
docker run --rm --network container:sonarqube curlimages/curl -sS --max-time 10 -o /dev/null -w '%{http_code}\n' http://192.168.247.10:8080/login
```

## 4. Prometheus and Grafana

Use a separate monitoring namespace. Check available memory and disk first. Choose a compatible kube-prometheus-stack chart version via helm search and set STACK_VERSION. Create grafana-admin privately with keys admin-user and admin-password before installing. Never expose Grafana publicly.

```bash
kubectl create namespace monitoring --dry-run=client -o yaml | kubectl apply -f -
kubectl create secret generic grafana-admin -n monitoring --from-literal=admin-user=admin --from-file=admin-password="$HOME/grafana-password"
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm repo update
helm search repo prometheus-community/kube-prometheus-stack --versions | head
helm upgrade --install monitoring prometheus-community/kube-prometheus-stack --version "${STACK_VERSION:?choose chart version}" -n monitoring -f ops/monitoring/values.yaml --wait --timeout 10m
kubectl apply -f ops/monitoring/dashboard.yaml
kubectl -n monitoring port-forward svc/monitoring-grafana 3000:80
```

Use a private password file without a trailing newline. Forward Mac port 3000 over SSH to EC2 localhost:3000. Select ShopSphere · K3s in Grafana. Check Prometheus targets, the prometheus datasource UID and kube-state-metrics if panels are empty. Metric storage is ephemeral. The base values disable notification delivery. On an existing Slack installation, always include the overlay below when upgrading.

### Slack and node capacity alerts

The overlay routes only ShopSphere alerts to Slack. It requires the existing monitoring/alertmanager-slack Secret with a webhook-url key. Keep the URL out of Git. Check the installed chart version before upgrading. The lab uses 96.9.1.

```bash
kubectl -n monitoring describe secret alertmanager-slack
helm list -n monitoring
helm upgrade monitoring prometheus-community/kube-prometheus-stack -n monitoring --version 96.9.1 --reuse-values -f ops/monitoring/values.yaml -f ops/monitoring/slack.yaml --wait --timeout 5m
kubectl get prometheusrules -n monitoring | grep shopsphere
```

Check the root disk and available memory expressions from slack.yaml in Grafana Explore without their final threshold comparisons. Each should return a ratio for the node. An empty result means missing metrics. Both warnings require five continuous minutes below the threshold. Confirm the original availability rules are still loaded. To roll back the monitoring release, inspect `helm history monitoring -n monitoring` and select the previous known-good revision for `helm rollback monitoring REVISION -n monitoring --wait`.

## Private network and Terraform state

CI validates both Terraform directories with backend access disabled. For live plans, use a separate working directory per root. Network state uses `network/terraform.tfstate` and RDS uses `rds/terraform.tfstate` in the same S3 bucket. Both use native locking. Stop if a checkout already contains local state and review migration before continuing.

Run from the repository root with the lab AWS role. The deployed network should show no changes.

```bash
terraform -chdir=infra/network init
terraform -chdir=infra/network plan
terraform -chdir=infra/network output private_subnet_ids
```

## 5. Optional RDS migration

RDS, backups and Secrets Manager can incur charges. The Terraform module provisions a single-AZ PostgreSQL instance in an existing Mumbai VPC. It does not create a VPC or migrate rows. Confirm instance class availability, two private subnet routes in distinct AZs and the dedicated EC2 node security group. Public IP assignment alone does not prove subnet privacy. Store state securely with encryption and locking before using a shared environment.

```bash
cd infra/rds
cp -n example.tfvars.sample terraform.tfvars
# Set vpc_id, both subnet IDs from the network output and node_security_group_id locally.
terraform init
terraform validate
terraform plan -out=tfplan
```

Review cost and the plan before any apply. Deletion protection and prevent_destroy are enabled. A future planned teardown requires both protections to be addressed and a unique final snapshot name.

After provisioning, access the managed admin credential privately through Secrets Manager. Create a dedicated login shopapp with privileges on the shop database and its schema. The current API initializes tables at startup. Restore into an empty target as the app owner with pg_restore --no-owner --no-acl --exit-on-error. Test on a separate copy first. Freeze writes before the final dump and compare order counts, totals and sequence values. Use a current AWS RDS CA bundle, verify-full and the actual RDS DNS hostname.

Create the rds-ca ConfigMap in shopsphere with file key global-bundle.pem and a separate rds-app Secret with key DB_PASSWORD. Keep postgres-secret unchanged. Apply these non-secret overrides through your chosen owner only after migration:

```yaml
externalDatabase:
  enabled: true
  host: replace-with-rds-endpoint
  user: shopapp
  existingSecret: rds-app
```

Local PostgreSQL remains running, with its PVC intact. Check connectivity and reads before reopening writes. If validation fails before writes resume, revert the override. Once new writes reach RDS, reconcile them before any cutback.

## 6. Manual GitOps deployment

After merging to main and installing Argo CD separately, review ops/argocd/application.yaml. It targets this cluster and shopsphere. Use a restricted AppProject for shared clusters. Choose this path only when standalone Helm does not own the same objects. Argo CD uses Helm to render the chart. It does not create a Helm release. The existing HPA owns backend replicas.

```bash
kubectl apply -f ops/argocd/application.yaml
argocd app diff shopsphere
```

Inspect the diff before manual sync in the UI. Automatic sync and pruning are off. Confirm readiness and test through Traefik on EC2:

```bash
kubectl -n shopsphere rollout status deployment/frontend
kubectl -n shopsphere rollout status deployment/backend
curl -fsS -H 'Host: shopsphere.test' http://127.0.0.1/api/products
```

For rollback revert the image tag change in Git and review the next sync. Never run competing Helm upgrades against Argo-managed resources.

### Roll back a release

From a clean branch based on current main, inspect the promotion commit with `git show COMMIT -- helm/shopsphere/values.yaml`. Confirm the previous tags still exist in ECR. Restore only those two image tags in a new PR. Keep unrelated configuration changes. After merging, refresh Argo CD and confirm the diff before syncing with prune, force and replace disabled. Leave the database and PVC intact. If a release changed the database schema, verify backward compatibility before rolling back.

```bash
kubectl -n shopsphere rollout status deploy/frontend --timeout=180s
kubectl -n shopsphere rollout status deploy/backend --timeout=180s
kubectl -n shopsphere get deploy -o custom-columns='NAME:.metadata.name,IMAGE:.spec.template.spec.containers[*].image'
curl -fsS -H 'Host: shopsphere.test' http://127.0.0.1/api/health | jq -e '.database=="connected"'
kubectl -n shopsphere exec postgres-0 -- psql -U postgres -d shop -c 'SELECT count(*), sum(total) FROM orders'
```

Compare totals to the pre-release baseline, accounting for new orders. A Git revert cannot undo database writes.

## 7. Host automation

The lab's Ubuntu host refreshes the existing ECR pull Secret at boot and every six hours. Keep the EC2 role and kubeconfig on the host. To reproduce the timer on another lab host, first verify the AWS account and Kubernetes context. Copy a reviewed script so switching Git branches cannot change the service.

```bash
aws sts get-caller-identity
kubectl config current-context
kubectl auth can-i patch secret/ecr-secret -n shopsphere
install -Dm700 ops/preview.sh "$HOME/.local/bin/shopsphere-ecr-refresh.sh"
```

Use the following units on the lab host. The copied script also accepts the earlier --refresh-ecr flag, which runs a Helm diff and requires a checkout. Switch the service argument to --refresh-only when installing the updated copy.

`/etc/systemd/system/ecr-refresh.service`

```ini
[Unit]
Description=ShopSphere ECR refresh
After=network-online.target k3s.service
Wants=network-online.target

[Service]
Type=oneshot
User=ubuntu
Environment=HOME=/home/ubuntu
Environment=KUBECONFIG=/home/ubuntu/.kube/config
Environment=PATH=/usr/local/bin:/usr/bin:/bin
ExecStart=/usr/bin/bash /home/ubuntu/.local/bin/shopsphere-ecr-refresh.sh --refresh-only
Restart=on-failure
RestartSec=120
TimeoutStartSec=90
```

`/etc/systemd/system/ecr-refresh.timer`

```ini
[Unit]
Description=Refresh ShopSphere ECR credentials

[Timer]
OnBootSec=2min
OnUnitActiveSec=6h
Unit=ecr-refresh.service

[Install]
WantedBy=timers.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl start ecr-refresh.service
sudo systemctl enable --now ecr-refresh.timer
systemctl list-timers ecr-refresh.timer
sudo journalctl -u ecr-refresh.service -n 10 --no-pager
```

After a reboot, check the CI dependencies before a build.

```bash
docker inspect -f '{{.Name}} {{.State.Status}} restart={{.HostConfig.RestartPolicy.Name}}' sonarqube jenkins shopsphere-agent-ci
free -h
df -h /
curl -fsS http://127.0.0.1:9000/api/system/status
```

If SonarQube is stopped, inspect its logs and memory headroom before starting it. Wait for UP before running Jenkins. Keep all dashboards behind SSH tunnels.
