import type { OrderItem } from './order-item'

export type OrderStatus =
  | 'DRAFT'
  | 'CONFIRMED'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'CANCELLED'

export type PaymentStatus =
  | 'PENDING'
  | 'PAID'
  | 'FAILED'
  | 'REFUNDED'

export type OrderCustomer = {
  company_name: string
}

export type Order = {
  id: string
  order_number: number
  customer_id: string
  status: OrderStatus
  payment_status: PaymentStatus
  total_amount: number
  notes: string | null
  created_at: string
  updated_at: string
  customer: OrderCustomer | null
  items: OrderItem[]
}