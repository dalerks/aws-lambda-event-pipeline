import { SQSHandler, SQSBatchResponse } from "aws-lambda";
import { putOrder, updateOrderStatus } from "../lib/dynamo";
import type { OrderEvent } from "../lib/types";

export const handler: SQSHandler = async (event): Promise<SQSBatchResponse> => {
  const failures: SQSBatchResponse["batchItemFailures"] = [];

  await Promise.all(
    event.Records.map(async (record) => {
      let order: OrderEvent;

      try {
        order = JSON.parse(record.body) as OrderEvent;
      } catch {
        console.error("Unparseable record", record.messageId);
        failures.push({ itemIdentifier: record.messageId });
        return;
      }

      try {
        // 1. Persist with status=processing (idempotent via ConditionExpression)
        await putOrder({
          ...order,
          status: "processing",
          createdAt: order.createdAt ?? new Date().toISOString(),
        });

        // 2. Business logic — fulfillment, inventory decrement, notifications, etc.
        await processOrder(order);

        // 3. Mark fulfilled
        await updateOrderStatus(order.orderId, "fulfilled", {
          processedAt: new Date().toISOString(),
        });

        console.log(`[ok] ${order.orderId}`);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`[fail] ${order.orderId}:`, message);

        await updateOrderStatus(order.orderId, "failed", {
          processedAt: new Date().toISOString(),
          error: message,
        }).catch(() => null); // don't mask original error

        failures.push({ itemIdentifier: record.messageId });
      }
    })
  );

  // Return partial failure list — SQS will retry only the failed messages
  return { batchItemFailures: failures };
};

async function processOrder(order: OrderEvent): Promise<void> {
  // Plug in your real business logic here:
  //   - Decrement inventory via separate service
  //   - Trigger fulfillment via 3PL API
  //   - Send confirmation email / Slack notification
  //   - Post to ERP/accounting
  console.log(
    `Processing order ${order.orderId} — ${order.items.length} items, total $${order.total}`
  );
}
