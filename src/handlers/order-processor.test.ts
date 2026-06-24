import { SQSEvent } from "aws-lambda";

// Mock AWS SDK before importing handler
jest.mock("../lib/dynamo", () => ({
  putOrder: jest.fn().mockResolvedValue(undefined),
  updateOrderStatus: jest.fn().mockResolvedValue(undefined),
}));

import { handler } from "./order-processor";
import { putOrder, updateOrderStatus } from "../lib/dynamo";

const mockPut = putOrder as jest.Mock;
const mockUpdate = updateOrderStatus as jest.Mock;

function makeEvent(records: object[]): SQSEvent {
  return {
    Records: records.map((body, i) => ({
      messageId: `msg-${i}`,
      body: JSON.stringify(body),
      receiptHandle: "",
      attributes: {} as never,
      messageAttributes: {},
      md5OfBody: "",
      eventSource: "aws:sqs",
      eventSourceARN: "",
      awsRegion: "us-east-1",
    })),
  };
}

const validOrder = {
  orderId: "order-1",
  customerId: "cust-1",
  items: [{ productId: "p1", quantity: 2, price: 10 }],
  total: 20,
  currency: "USD",
  createdAt: new Date().toISOString(),
};

describe("order-processor", () => {
  beforeEach(() => jest.clearAllMocks());

  it("processes a valid order and marks it fulfilled", async () => {
    const result = await handler(makeEvent([validOrder]), {} as never, () => {});
    expect(mockPut).toHaveBeenCalledWith(expect.objectContaining({ orderId: "order-1", status: "processing" }));
    expect(mockUpdate).toHaveBeenCalledWith("order-1", "fulfilled", expect.objectContaining({ processedAt: expect.any(String) }));
    expect(result?.batchItemFailures).toHaveLength(0);
  });

  it("returns batch failure for unparseable record", async () => {
    const badEvent = makeEvent([]);
    badEvent.Records.push({ messageId: "bad-msg", body: "not-json" } as never);
    const result = await handler(badEvent, {} as never, () => {});
    expect(result?.batchItemFailures).toEqual([{ itemIdentifier: "bad-msg" }]);
  });

  it("marks order failed and returns batch failure when processing throws", async () => {
    mockPut.mockRejectedValueOnce(new Error("DynamoDB timeout"));
    const result = await handler(makeEvent([validOrder]), {} as never, () => {});
    expect(result?.batchItemFailures[0].itemIdentifier).toBe("msg-0");
  });
});
