import { APIGatewayProxyHandler } from "aws-lambda";
import { SQSClient, SendMessageCommand } from "@aws-sdk/client-sqs";
import type { OrderEvent } from "../lib/types";

const sqs = new SQSClient({ region: process.env.REGION ?? "us-east-1" });
const QUEUE_URL = process.env.ORDER_QUEUE_URL!;

export const handler: APIGatewayProxyHandler = async (event) => {
  let body: OrderEvent;

  try {
    body = JSON.parse(event.body ?? "{}");
  } catch {
    return { statusCode: 400, body: JSON.stringify({ error: "Invalid JSON" }) };
  }

  if (!body.orderId || !body.customerId || !Array.isArray(body.items)) {
    return { statusCode: 400, body: JSON.stringify({ error: "Missing required fields" }) };
  }

  await sqs.send(
    new SendMessageCommand({
      QueueUrl: QUEUE_URL,
      MessageBody: JSON.stringify(body),
      MessageGroupId: body.customerId,       // FIFO ordering per customer
      MessageDeduplicationId: body.orderId,  // idempotent delivery
    })
  );

  return {
    statusCode: 202,
    body: JSON.stringify({ queued: true, orderId: body.orderId }),
  };
};
