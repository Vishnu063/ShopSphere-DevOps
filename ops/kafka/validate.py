"""Validate the opt-in Kafka lab manifests without touching Kubernetes."""
from pathlib import Path
import base64
import json
import yaml

ROOT = Path(__file__).resolve().parent
with (ROOT / "stack.yaml").open(encoding="utf-8") as stream:
    resources = [item for item in yaml.safe_load_all(stream) if item]
objects = {(item["kind"], item["metadata"]["namespace"], item["metadata"]["name"]): item
           for item in resources}
assert len(resources) == len(objects) == 11
ns = "shopsphere-kafka"
def resource(kind, name, namespace=ns):
    return objects[kind, namespace, name]

for item in resources:
    assert item["metadata"]["namespace"] in {ns, "monitoring"}
    assert item["kind"] not in {"Ingress", "Secret"}
    if item["kind"] == "Service":
        assert item["spec"].get("type", "ClusterIP") == "ClusterIP"
        assert all("nodePort" not in port for port in item["spec"]["ports"])
    if item["kind"] in {"StatefulSet", "Deployment"}:
        pod = item["spec"]["template"]["spec"]
        assert not pod["automountServiceAccountToken"]
        for container in pod["containers"]:
            assert ":" in container["image"] and not container["image"].endswith(":latest")
            assert container["resources"]["requests"]["memory"]
            assert container["resources"]["limits"]["memory"]
            assert container["securityContext"]["allowPrivilegeEscalation"] is False

broker = resource("StatefulSet", "kafka")["spec"]
assert broker["replicas"] == 1
assert broker["serviceName"] == "kafka-headless"
assert broker["volumeClaimTemplates"][0]["spec"]["storageClassName"] == "local-path"
assert broker["persistentVolumeClaimRetentionPolicy"] == {"whenDeleted": "Retain", "whenScaled": "Retain"}
env = {e["name"]: e["value"] for e in broker["template"]["spec"]["containers"][0]["env"]}
assert len(base64.urlsafe_b64decode(env["CLUSTER_ID"] + "==")) == 16
assert env["KAFKA_PROCESS_ROLES"] == "broker,controller"
assert env["KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR"] == "1"
assert env["KAFKA_AUTO_CREATE_TOPICS_ENABLE"] == "false"
assert env["KAFKA_ADVERTISED_LISTENERS"] == "PLAINTEXT://kafka.shopsphere-kafka.svc.cluster.local:9092"
assert resource("Service", "kafka-headless")["spec"]["publishNotReadyAddresses"]
assert resource("NetworkPolicy", "kafka-private")["spec"]["podSelector"]["matchLabels"]["app"] == "kafka"
ui = resource("Deployment", "kafka-ui")["spec"]["template"]["spec"]["containers"][0]
ui_env = {e["name"]: e["value"] for e in ui["env"]}
assert ui_env["KAFKA_CLUSTERS_0_READONLY"] == "true"
monitor = resource("ServiceMonitor", "shopsphere-kafka", "monitoring")
assert monitor["metadata"]["labels"]["release"] == "monitoring"
assert monitor["spec"]["namespaceSelector"]["matchNames"] == [ns]
exporter = resource("Service", "kafka-exporter")
assert monitor["spec"]["selector"]["matchLabels"] == exporter["metadata"]["labels"]
assert monitor["spec"]["endpoints"][0]["port"] == exporter["spec"]["ports"][0]["name"]
dashboard = resource("ConfigMap", "shopsphere-kafka-dashboard", "monitoring")
assert len(json.loads(dashboard["data"]["shopsphere-kafka.json"])["panels"]) == 4
application = yaml.safe_load((ROOT.parent / "argocd/kafka-application.yaml").read_text())
assert application["spec"]["source"]["path"] == "ops/kafka"
assert application["spec"]["destination"]["namespace"] == ns
assert "automated" not in application["spec"]["syncPolicy"]
print("Kafka manifest, security boundaries, persistence, monitoring and manual sync checks passed.")
