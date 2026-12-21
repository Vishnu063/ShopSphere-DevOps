terraform {
  required_version = ">= 1.10.0"
  backend "s3" {
    bucket       = "shopsphere-tfstate-875068569114-22fbd830"
    key          = "rds/terraform.tfstate"
    region       = "ap-south-1"
    encrypt      = true
    use_lockfile = true
  }

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }
}

provider "aws" {
  region = "ap-south-1"
}

variable "vpc_id" { type = string }
variable "private_subnet_ids" {
  type = set(string)
  validation {
    condition     = length(var.private_subnet_ids) >= 2
    error_message = "Provide private subnets in at least two availability zones."
  }
}
variable "node_security_group_id" { type = string }

data "aws_subnet" "db" {
  for_each = var.private_subnet_ids
  id       = each.key
}
data "aws_security_group" "node" {
  id = var.node_security_group_id
}

resource "aws_db_subnet_group" "shop" {
  name       = "shopsphere-db"
  subnet_ids = var.private_subnet_ids
  lifecycle {
    precondition {
      condition = (
        length(toset([for s in data.aws_subnet.db : s.availability_zone])) >= 2 &&
        alltrue([for s in data.aws_subnet.db : s.vpc_id == var.vpc_id && !s.map_public_ip_on_launch])
      )
      error_message = "Select subnets in this VPC across two AZs with public IP assignment disabled."
    }
  }
}

resource "aws_security_group" "db" {
  name_prefix = "shopsphere-rds-"
  description = "ShopSphere PostgreSQL from K3s nodes"
  vpc_id      = var.vpc_id
}
resource "aws_vpc_security_group_ingress_rule" "postgres" {
  security_group_id            = aws_security_group.db.id
  referenced_security_group_id = data.aws_security_group.node.id
  ip_protocol                  = "tcp"
  from_port                    = 5432
  to_port                      = 5432
  lifecycle {
    precondition {
      condition     = data.aws_security_group.node.vpc_id == var.vpc_id
      error_message = "The node security group must belong to this VPC."
    }
  }
}

resource "aws_db_instance" "shop" {
  identifier                  = "shopsphere-postgres"
  engine                      = "postgres"
  engine_version              = "16"
  instance_class              = "db.t4g.micro"
  allocated_storage           = 20
  storage_type                = "gp3"
  storage_encrypted           = true
  db_name                     = "shop"
  username                    = "shopadmin"
  manage_master_user_password = true
  db_subnet_group_name        = aws_db_subnet_group.shop.name
  vpc_security_group_ids      = [aws_security_group.db.id]
  publicly_accessible         = false
  backup_retention_period     = 7
  deletion_protection         = true
  skip_final_snapshot         = false
  final_snapshot_identifier   = "shopsphere-postgres-final"
  lifecycle {
    prevent_destroy = true
  }
}
output "database_host" {
  value = aws_db_instance.shop.address
}
