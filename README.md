# arenapro

[![CI](https://github.com/LUCASbrms/arenapro/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/LUCASbrms/arenapro/actions/workflows/ci.yml)

A cada push e pull request na `main`, o GitHub Actions sobe um PostgreSQL 17, aplica as migrations, checa os tipos (`tsc`) e roda os testes da API (Jest + Supertest).
