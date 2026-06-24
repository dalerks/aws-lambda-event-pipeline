export type OrderStatus = "pending" | "processing" | "fulfilled" | "failed";

export interface OrderEvent {
  orderId: string;
  customerId: string;
  items: Array<{
    productId: string;
    quantity: number;
    price: number;
  }>;
  total: number;
  currency: string;
  createdAt: string;
}

export interface OrderRecord extends OrderEvent {
  status: OrderStatus;
  processedAt?: string;
  error?: string;
}
