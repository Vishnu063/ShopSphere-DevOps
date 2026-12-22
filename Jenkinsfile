pipeline {
  agent { label 'shopsphere' }
  options {
    disableConcurrentBuilds()
    timeout(time: 40, unit: 'MINUTES')
    skipDefaultCheckout(true)
  }
  parameters {
    booleanParam(name: 'PUBLISH', defaultValue: false, description: 'Push scanned images from trusted main only')
  }
  environment { AWS_DEFAULT_REGION = 'ap-south-1' }
  stages {
    stage('Checkout') {
      steps {
        deleteDir()
        checkout scm
        script { env.TAG_ID = sh(script: 'git rev-parse --short=12 HEAD', returnStdout: true).trim() }
      }
    }
    stage('Validate') {
      steps {
        sh 'bash ops/check.sh'
        sh 'trivy fs --scanners secret,vuln --severity HIGH,CRITICAL --exit-code 1 .'
      }
    }
    stage('Frontend tests and coverage') {
      steps {
        sh 'bash ops/test-frontend.sh'
        archiveArtifacts artifacts: 'reports/frontend/lcov.info', fingerprint: true
      }
    }
    stage('SonarQube') {
      steps {
        withSonarQubeEnv('SonarQube') { sh 'sonar-scanner' }
        timeout(time: 10, unit: 'MINUTES') { waitForQualityGate abortPipeline: true }
      }
    }
    stage('Build and test') {
      steps {
        sh 'bash ops/build.sh'
      }
    }
    stage('Publish to ECR') {
      when { allOf { branch 'main'; expression { params.PUBLISH } } }
      steps { sh 'bash ops/publish.sh' }
    }
  }
}
