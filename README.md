# OpenInterview

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/images/logo.svg">
    <img src="public/images/logo-light.svg" width="360" alt="OpenInterview">
  </picture>
</p>

**English** · [Tiếng Việt](README.vi.md)

[Live Demo](https://openinterview-three.vercel.app) · [Sign In](https://openinterview-three.vercel.app/login) · [Documentation](docs/README.md)

## Introduction

**OpenInterview** helps HR teams run practice interviews in Vietnamese or English. Each session has five questions. HR reviews excerpts from the candidate's answers instead of receiving scores or automated hiring decisions.

## Live Demo

1. [Sign in with Google](https://openinterview-three.vercel.app/login) and open [My Rooms](https://openinterview-three.vercel.app/roles). **No room assigned** means your account hasn't been invited to a room yet.
2. [HR](https://openinterview-three.vercel.app/hr) users with campaign access create a room, enter the job description (JD), optionally select a sample CV, and invite a candidate who has already signed in.
3. The candidate chooses a context source before starting and answers all five questions. HR can then open the report and review the original answers.

## Core Features

| Use Case | How It Works |
| --- | --- |
| Set up an interview | HR creates a room, selects the language, sets the duration, and assigns a candidate. |
| Tailor questions to the context | Question 3 uses the JD or selected CV. Question 4 follows up on the previous answer. Questions 1, 2, and 5 use fixed templates. |
| Try a voice interview | [Admins](https://openinterview-three.vercel.app/admin) set a voice quota per room. Candidates can edit the transcript before submitting or switch back to typing. |
| Check evidence in the report | HR can follow citations back to the original answers. Ending a session early does not generate a report. |

## Architecture

### Interview Processing

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/architecture/diagrams/system-processing/system-processing-dark.png">
    <img src="docs/architecture/diagrams/system-processing/system-processing-light.png" width="1200" alt="Interview workflow from room setup and quotas through five questions and an evidence report for HR">
  </picture>
</p>

### RAG and Guardrails

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/architecture/diagrams/rag-guardrail/rag-guardrail-dark.png">
    <img src="docs/architecture/diagrams/rag-guardrail/rag-guardrail-light.png" width="1200" alt="CV filtering, context retrieval for question 3, and question validation before display">
  </picture>
</p>

| Stage | How It Works |
| --- | --- |
| CV preparation | Extract text from a sample CV, filter out instruction-like content, and split the remaining text into chunks. The original PDF is not stored. |
| Retrieval for question 3 | Rank by keyword overlap by default, or use pgvector when enabled. If no chunks match, use the JD alone. |
| Question generation | Only questions 3 and 4 can call Gemini. If a proposal is invalid, the quota is exhausted, or the service fails, use a rule-based question. |

### Production Deployment

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/architecture/diagrams/deployment/deployment-dark.png">
    <img src="docs/architecture/diagrams/deployment/deployment-light.png" width="1200" alt="Next.js on Vercel proxies requests to FastAPI on Render, backed by PostgreSQL on Supabase; GitHub Actions and Terraform coordinate releases">
  </picture>
</p>

Next.js on Vercel forwards API requests to FastAPI on Render. FastAPI uses PostgreSQL on Supabase. GitHub Actions checks the deployed backend revision and API readiness on Render before releasing the frontend on Vercel.


## Offline Evaluation

The test keeps the sample JD `Build and evaluate RAG applications.` fixed, changes the sample CV, and checks the technical question:

| Context Source | Observed Result |
| --- | --- |
| JD only, or no relevant information in the CV | The question uses only the JD. |
| CV with a PyTorch document classification project | The question may mention PyTorch. |
| CV with a FastAPI search project | The question may mention FastAPI. |

The [evaluation report](docs/ai/rag-evaluation-results.md) records **14 out of 14 offline cases passing**. These are regression test results, not a benchmark of Gemini output quality or live vector retrieval.

## Installation

Requires **Node.js 24** and **Python 3.12**.

```sh
npm ci
python3.12 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements-test.txt
```

## Quick Start

```sh
npm run dev:local
```

Open [localhost:3000](http://127.0.0.1:3000/). This command starts only the web app and does not require an AI API key. To sign in and join a room locally, [configure PostgreSQL and Google OAuth](docs/contributing/google-auth.md), stop the web app, then run `npm run test:auth`.

## Testing and Operations

```sh
bash scripts/dev.sh test
node --test tests/*.test.mjs
.venv/bin/python -m tests.test_rag_comparison
```

- [API health](https://openinterview-api.onrender.com/health) · [Database readiness](https://openinterview-api.onrender.com/ready). The first request may take longer while Render starts up.
- [GitHub Actions](https://github.com/apase95/OpenInterview/actions/workflows/ci.yml?query=branch%3Amain): open the **Summary** for a run on `main` to compare the deployed frontend and backend commits.

## Documentation

- [Demo guide and limitations](docs/ai/interviews.md)
- [Local development, Docker, and testing](docs/contributing/development.md)
- [Deployment, secrets, and approvals](docs/deployment.md)
