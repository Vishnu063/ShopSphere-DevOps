FROM docker:29-cli AS dockercli
RUN set -eu; mkdir /plugins; for name in docker-compose docker-buildx; do path="$(find /usr -type f -name "$name" -print -quit)"; test -x "$path"; cp "$path" /plugins/; done

FROM hashicorp/terraform:1.12.2 AS terraform
FROM aquasec/trivy:0.69.3 AS trivy
FROM jenkins/inbound-agent:jdk21
USER root
COPY --from=dockercli /usr/local/bin/docker /usr/local/bin/docker
COPY --from=dockercli /plugins/ /usr/local/libexec/docker/cli-plugins/
COPY --from=terraform /bin/terraform /usr/local/bin/terraform
COPY --from=trivy /usr/local/bin/trivy /usr/local/bin/trivy

RUN apt-get update && apt-get install -y --no-install-recommends awscli ca-certificates curl openssl python3-yaml unzip && rm -rf /var/lib/apt/lists/*
# The learning cluster and its agent run on Linux amd64.
ARG HELM_VERSION=4.1.3
ARG SCANNER_VERSION=7.2.0.5079
RUN set -eu; test "$(dpkg --print-architecture)" = amd64; \
    cd /tmp; helm_archive="helm-v${HELM_VERSION}-linux-amd64.tar.gz"; \
    curl -fsSLO "https://get.helm.sh/$helm_archive"; \
    curl -fsSLo helm.checksum "https://get.helm.sh/$helm_archive.sha256sum"; \
    printf '%s  %s\n' "$(awk '{print $1}' helm.checksum)" "$helm_archive" | sha256sum -c -; \
    tar -xzf "$helm_archive" linux-amd64/helm; install linux-amd64/helm /usr/local/bin/helm; \
    curl -fsSLo scanner.zip "https://binaries.sonarsource.com/Distribution/sonar-scanner-cli/sonar-scanner-cli-${SCANNER_VERSION}-linux-x64.zip"; \
    unzip -q scanner.zip -d /opt; ln -s "/opt/sonar-scanner-${SCANNER_VERSION}-linux-x64/bin/sonar-scanner" /usr/local/bin/sonar-scanner; \
    rm -rf linux-amd64 "$helm_archive" helm.checksum scanner.zip

USER jenkins
RUN java -version && git --version && docker --version && docker compose version && docker buildx version && helm version --short && terraform version && trivy --version && sonar-scanner --version && aws --version && python3 -c "import yaml"
