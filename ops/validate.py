"""Validate Helm renderings without connecting to a cluster."""
import json
from pathlib import Path
import sys
import yaml

def read(name):
    data = yaml.safe_load_all((Path(sys.argv[1]) / (name + ".yaml")).read_text())
    return {(obj["kind"], obj["metadata"]["name"]): obj["spec"] if "spec" in obj else obj["data"]
            for obj in data if obj}

base, off, rds = map(read, ["default", "off", "rds"])
assert len(base) == 10
assert set(base) - set(off) == {("Ingress", "shopsphere-ingress"), ("HorizontalPodAutoscaler", "backend-hpa")}
assert "replicas" not in base["Deployment", "backend"]
assert off["Deployment", "backend"]["replicas"] == 1
assert base["ConfigMap", "backend-config"]["PGHOST"] == "postgres"
assert base["StatefulSet", "postgres"] == rds["StatefulSet", "postgres"]
assert rds["ConfigMap", "backend-config"]["PGSSLMODE"] == "verify-full"
pod = rds["Deployment", "backend"]["template"]["spec"]
assert pod["containers"][0]["env"][0]["valueFrom"]["secretKeyRef"]["name"] == "rds-app"
assert pod["volumes"][0]["configMap"]["name"] == "rds-ca"
dashboard = yaml.safe_load(Path("ops/monitoring/dashboard.yaml").read_text())
assert len(json.loads(dashboard["data"]["shopsphere.json"])["panels"]) == 4
assert "automated" not in yaml.safe_load(Path("ops/argocd/application.yaml").read_text())["spec"]["syncPolicy"]
assert yaml.safe_load(Path("ops/monitoring/values.yaml").read_text())["additionalPrometheusRulesMap"]
print("Chart, RDS override, dashboard and manual sync checks passed")
