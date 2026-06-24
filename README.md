# aws-lambda-event-pipeline

> Event-driven order processing pipeline — API Gateway → SQS → Lambda → DynamoDB. Built with TypeScript and deployed via AWS SAM. Handles partial batch failures, dead-letter queuing, and per-customer FIFO ordering.

## Business Problem Solved

High-volume order events need to be ingested fast (<50ms response), processed reliably (no lost events), and retried safely (idempotent, partial batch failures). This pipeline decouples ingest from processing using SQS as a durable buffer — the ingest Lambda returns 202 immediately and the processor Lambda handles the work asynchronously with automatic retries and a dead-letter queue for permanent failures.

## Architecture

```
Client / Platform
       │
       │  POST /orders/ingest
       ▼
┌──────────────────────┐
│  webhook-ingest      │  API Gateway + Lambda
│  Lambda              │  Validates payload
│                      │  Deduplicates on orderId
│  → 202 Accepted      │  FIFO grouped by customerId
└──────────┬───────────┘
           │  SendMessage
           ▼
┌──────────────────────┐
│  SQS Order Queue     │  Durable buffer
│  (FIFO)              │  VisibilityTimeout: 60s
│                      │  maxReceiveCount: 3
│  → DLQ on failure    │  DLQ retention: 14 days
└──────────┬───────────┘
           │  BatchSize: 10
           ▼
┌──────────────────────┐
│  order-processor     │  Lambda (SQS trigger)
│  Lambda              │
│  1. Persist to DDB   │──▶ DynamoDB (status=processing)
│  2. Business logic   │──▶ fulfillment / ERP / notify
│  3. Mark fulfilled   │──▶ DynamoDB (status=fulfilled)
│                      │
│  Partial failures    │──▶ SQS retries failed msgs only
└──────────────────────┘
```

## What It Demonstrates

| Pattern | Implementation |
|---|---|
| Async ingest | API Gateway Lambda returns 202, SQS buffers work |
| Idempotent delivery | `MessageDeduplicationId = orderId` on SQS FIFO |
| Per-customer ordering | `MessageGroupId = customerId` on SQS FIFO |
| Partial batch failures | `ReportBatchItemFailures` — only failed records retry |
| Dead-letter queue | 3 retries then DLQ with 14-day retention for inspection |
| Conditional write | DynamoDB `ConditionExpression` prevents double-processing |

## Tech Stack

| Layer | Choice |
|---|---|
| Runtime | Node.js 20 + TypeScript |
| Compute | AWS Lambda |
| Queue | SQS (FIFO) + DLQ |
| Storage | DynamoDB (on-demand) |
| IaC | AWS SAM (`template.yaml`) |
| Testing | Jest with mocked AWS SDK |

## Project Structure

```
src/
├── handlers/
│   ├── webhook-ingest.ts        # API Gateway → SQS enqueue
│   ├── order-processor.ts       # SQS consumer + DynamoDB write
│   └── order-processor.test.ts  # Jest unit tests
└── lib/
    ├── dynamo.ts                 # DynamoDB document client helpers
    └── types.ts                  # Shared TypeScript types
template.yaml                     # AWS SAM — Lambda, SQS, DynamoDB, IAM
```

## Setup & Deploy

### Prerequisites

- [AWS SAM CLI](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html)
- AWS credentials configured (`aws configure`)
- Node.js 20+

### Build & Deploy

```bash
git clone https://github.com/dalerks/aws-lambda-event-pipeline
cd aws-lambda-event-pipeline
npm install
npm run build          # tsc → dist/
sam deploy --guided    # first deploy — creates samconfig.toml
```

### Test Locally

```bash
sam local start-api
curl -X POST http://localhost:3000/orders/ingest \
  -H "Content-Type: application/json" \
  -d '{"orderId":"order-001","customerId":"cust-1","items":[{"productId":"p1","quantity":2,"price":29.99}],"total":59.98,"currency":"USD","createdAt":"2026-06-24T00:00:00Z"}'
# {"queued":true,"orderId":"order-001"}
```

### Unit Tests

```bash
npm test
```

3 tests: successful processing, unparseable record, DynamoDB failure with batch failure response.

## Adding Business Logic

The `processOrder` function in `order-processor.ts` is the integration point:

```typescript
async function processOrder(order: OrderEvent): Promise<void> {
  // Add your integrations here:
  await fulfillmentAPI.createShipment(order);
  await inventoryService.decrementStock(order.items);
  await emailService.sendConfirmation(order.customerId);
}
```
