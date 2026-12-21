terraform {
  backend "s3" {
    bucket       = "shopsphere-tfstate-875068569114-22fbd830"
    key          = "network/terraform.tfstate"
    region       = "ap-south-1"
    encrypt      = true
    use_lockfile = true
  }
}
