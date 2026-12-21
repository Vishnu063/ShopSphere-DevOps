terraform {
  required_version = ">= 1.10.0"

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

variable "vpc_id" {
  type    = string
  default = "vpc-092065c8c9b3a7911"
}

locals {
  private_subnets = {
    a = {
      cidr = "172.31.64.0/24"
      az   = "ap-south-1a"
    }
    b = {
      cidr = "172.31.65.0/24"
      az   = "ap-south-1b"
    }
  }
}

resource "aws_subnet" "private" {
  for_each = local.private_subnets

  vpc_id                  = var.vpc_id
  cidr_block              = each.value.cidr
  availability_zone       = each.value.az
  map_public_ip_on_launch = false

  tags = {
    Name = "shopsphere-private-${each.key}"
  }
}

resource "aws_route_table" "private" {
  vpc_id = var.vpc_id

  tags = {
    Name = "shopsphere-private-rt"
  }
}

resource "aws_route_table_association" "private" {
  for_each = aws_subnet.private

  subnet_id      = each.value.id
  route_table_id = aws_route_table.private.id
}

output "private_subnet_ids" {
  value = [for subnet in aws_subnet.private : subnet.id]
}
