# ShopSphere Kafka lab

Independent opt-in Argo CD application for one Apache Kafka KRaft broker, read-only Kafbat UI, Kafka Exporter, a ServiceMonitor, Grafana dashboard and alerts. All services are ClusterIP; only reach UI through SSH port forwarding. The broker accepts plaintext connections from the lab namespace and ShopSphere backend pods; this is a private learning environment, not an authenticated or highly available production cluster.

Kafka does not create AWS resources and is free to self-host. It uses the existing K3s local-path storage class. By default the UI is scaled to zero. The active broker and exporter request 544 MiB RAM and 175m CPU; combined limits are 1,152 MiB RAM and 750m CPU. Enabling UI adds 256 MiB requested and 640 MiB limited memory. Check actual capacity before syncing. The 2 GiB PVC stays after StatefulSet deletion; the log retention settings are per partition, not a hard disk cap. Do not run heavy Jenkins builds during initial startup on this small node.

## Deploy after review

From a clean checkout of merged main:

```bash
free -h
df -h /
kubectl top nodes
kubectl get storageclass local-path
kubectl get prometheus -n monitoring
kubectl config current-context
python3 ops/kafka/validate.py
```

For the reduced, broker-and-exporter-only lab, check that at least roughly 1.5 GiB of host RAM is available, that CPU is not saturated, and that Jenkins is idle. Monitor memory after syncing and stop if memory becomes pressured. Allow roughly 2.5 GiB of available host RAM before enabling UI. These are conservative operational guidelines, not vendor minimums.

Scan the pinned third-party images before syncing; investigate any blocked fixable HIGH/CRITICAL findings rather than weakening the scan:

```bash
for image in apache/kafka:4.4.0 ghcr.io/kafbat/kafka-ui:v1.5.0 danielqsj/kafka-exporter:v1.12.0; do
  trivy image --scanners vuln --severity HIGH,CRITICAL --ignore-unfixed --exit-code 1 "$image" || exit 1
done
```

Register the independent application (it does not sync automatically):

```bash
kubectl apply -f ops/argocd/kafka-application.yaml
kubectl get applications -n argocd
```

In Argo CD select **shopsphere-kafka**, review the resources and sync manually. Leave prune, force and replace off. It creates the destination namespace and uniquely named monitoring objects in monitoring. The existing shopsphere application and PostgreSQL PVC are untouched.

```bash
kubectl -n shopsphere-kafka rollout status statefulset/kafka --timeout=5m
kubectl -n shopsphere-kafka rollout status deployment/kafka-exporter --timeout=5m
kubectl -n shopsphere-kafka get pods,svc,pvc
kubectl get servicemonitor,prometheusrule -n monitoring | grep shopsphere-kafka
```

## Practice with a synthetic order event

Only do this after the broker is ready. These commands use the client bundled with the broker image; run the topic creation once (idempotent). The sample message is synthetic, with no payment or real order data.

```bash
kubectl -n shopsphere-kafka exec kafka-0 -- /opt/kafka/bin/kafka-topics.sh --bootstrap-server kafka:9092 --create --if-not-exists --topic order-created --partitions 1 --replication-factor 1
printf '%s\n' '{"event":"order-created","order_id":"demo-1","total_inr":4798}' | kubectl -n shopsphere-kafka exec -i kafka-0 -- /opt/kafka/bin/kafka-console-producer.sh --bootstrap-server kafka:9092 --topic order-created
kubectl -n shopsphere-kafka exec kafka-0 -- /opt/kafka/bin/kafka-console-consumer.sh --bootstrap-server kafka:9092 --topic order-created --group shopsphere-demo --from-beginning --max-messages 1 --timeout-ms 15000
kubectl -n shopsphere-kafka exec kafka-0 -- /opt/kafka/bin/kafka-consumer-groups.sh --bootstrap-server kafka:9092 --describe --group shopsphere-demo
```

The website still writes orders directly to PostgreSQL. This first infrastructure phase does not publish real checkout events automatically. A separate reviewed change can use a transactional outbox and idempotent consumer to make that integration reliable.

## Observe

Kafka UI starts disabled (zero replicas) to conserve RAM. When there is enough capacity, make a reviewed Git change to its Deployment replica count of one and sync Argo CD. After the UI pod is ready, start a private forward on EC2:

```bash
kubectl -n shopsphere-kafka port-forward svc/kafka-ui 8083:8080
```

On Mac add a new SSH tunnel with `-L 8083:127.0.0.1:8083` (use the current EC2 host and existing key); browse http://localhost:8083. The UI is read-only and unauthenticated: never expose it publicly.

In Prometheus Targets confirm the Kafka Exporter target is UP; in Grafana open **ShopSphere · Kafka**. No lag appears until a group commits offsets. Queries use the namespace label from Prometheus Kubernetes discovery. Check metrics if a panel is empty:

```bash
kubectl -n shopsphere-kafka port-forward svc/kafka-exporter 9308:9308
```

On EC2 in another terminal, run `curl -fsS http://localhost:9308/metrics | grep -E '^kafka_(brokers|topic_partitions|consumergroup_lag)'`.

## Stop or rollback

If memory is tight, pause the application by reviewing a Git change to set UI (and if needed the exporter and broker) replicas to zero; manual sync is required. Scale down only after ensuring no active event flow depends on the broker. Retain the Kafka PVC and existing ShopSphere PVC. Avoid deleting the namespace. While the broker is intentionally down, the broker availability alert will fire. A single broker is not an HA design; hardening, authentication/TLS, backup, and replication are prerequisites for production.
