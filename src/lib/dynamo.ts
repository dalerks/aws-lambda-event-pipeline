import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand, UpdateCommand, GetCommand } from "@aws-sdk/lib-dynamodb";
import type { OrderRecord } from "./types";

const client = new DynamoDBClient({ region: process.env.REGION ?? "us-east-1" });
export const ddb = DynamoDBDocumentClient.from(client);

const TABLE = process.env.ORDERS_TABLE!;

export async function putOrder(order: OrderRecord): Promise<void> {
  await ddb.send(
    new PutCommand({
      TableName: TABLE,
      Item: order,
      ConditionExpression: "attribute_not_exists(orderId)",
    })
  );
}

export async function updateOrderStatus(
  orderId: string,
  status: OrderRecord["status"],
  extra?: { processedAt?: string; error?: string }
): Promise<void> {
  await ddb.send(
    new UpdateCommand({
      TableName: TABLE,
      Key: { orderId },
      UpdateExpression:
        "SET #s = :status, processedAt = :ts" + (extra?.error ? ", #err = :err" : ""),
      ExpressionAttributeNames: {
        "#s": "status",
        ...(extra?.error ? { "#err": "error" } : {}),
      },
      ExpressionAttributeValues: {
        ":status": status,
        ":ts": extra?.processedAt ?? new Date().toISOString(),
        ...(extra?.error ? { ":err": extra.error } : {}),
      },
    })
  );
}

export async function getOrder(orderId: string): Promise<OrderRecord | undefined> {
  const result = await ddb.send(new GetCommand({ TableName: TABLE, Key: { orderId } }));
  return result.Item as OrderRecord | undefined;
}
