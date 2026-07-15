import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import StatCard from '../components/StatCard'
import { supabase } from '../lib/supabase'
import type {
  Order,
  OrderStatus,
  PaymentStatus,
} from '../types/order'

type DashboardStats = {
  customers: number
  orders: number
  toProcess: number
  revenue: number
}

type PaidOrderAmount = {
  total_amount: number
}

const initialStats: DashboardStats = {
  customers: 0,
  orders: 0,
  toProcess: 0,
  revenue: 0,
}

const orderFields = `
  id,
  order_number,
  customer_id,
  status,
  payment_status,
  total_amount,
  notes,
  created_at,
  updated_at,
  customer:customers (
    company_name
  )
`

const orderStatusLabels: Record<OrderStatus, string> = {
  DRAFT: 'Bozza',
  CONFIRMED: 'Confermato',
  PROCESSING: 'In lavorazione',
  COMPLETED: 'Completato',
  CANCELLED: 'Annullato',
}

const paymentStatusLabels: Record<PaymentStatus, string> = {
  PENDING: 'In attesa',
  PAID: 'Pagato',
  FAILED: 'Fallito',
  REFUNDED: 'Rimborsato',
}

function formatOrderNumber(orderNumber: number) {
  return `ORD-${String(orderNumber).padStart(6, '0')}`
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat('it-IT', {
    style: 'currency',
    currency: 'EUR',
  }).format(value)
}

function getOrderStatusClass(status: OrderStatus) {
  const classes: Record<OrderStatus, string> = {
    DRAFT: 'draft',
    CONFIRMED: 'confirmed',
    PROCESSING: 'processing',
    COMPLETED: 'completed',
    CANCELLED: 'cancelled',
  }

  return classes[status]
}

function getPaymentStatusClass(status: PaymentStatus) {
  const classes: Record<PaymentStatus, string> = {
    PENDING: 'pending',
    PAID: 'paid',
    FAILED: 'failed',
    REFUNDED: 'refunded',
  }

  return classes[status]
}

function DashboardPage() {
  const navigate = useNavigate()

  const [stats, setStats] =
    useState<DashboardStats>(initialStats)

  const [recentOrders, setRecentOrders] = useState<Order[]>(
    [],
  )

  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    let isMounted = true

    async function loadDashboard() {
      setLoading(true)
      setErrorMessage('')

      const [
        customersResult,
        ordersResult,
        toProcessResult,
        paidOrdersResult,
        recentOrdersResult,
      ] = await Promise.all([
        supabase
          .from('customers')
          .select('*', {
            count: 'exact',
            head: true,
          }),

        supabase
          .from('orders')
          .select('*', {
            count: 'exact',
            head: true,
          }),

        supabase
          .from('orders')
          .select('*', {
            count: 'exact',
            head: true,
          })
          .in('status', [
            'DRAFT',
            'CONFIRMED',
            'PROCESSING',
          ]),

        supabase
          .from('orders')
          .select('total_amount')
          .eq('payment_status', 'PAID')
          .overrideTypes<
            PaidOrderAmount[],
            { merge: false }
          >(),

        supabase
          .from('orders')
          .select(orderFields)
          .order('created_at', {
            ascending: false,
          })
          .limit(5)
          .overrideTypes<Order[], { merge: false }>(),
      ])

      if (!isMounted) {
        return
      }

      const error =
        customersResult.error ??
        ordersResult.error ??
        toProcessResult.error ??
        paidOrdersResult.error ??
        recentOrdersResult.error

      if (error) {
        setErrorMessage(
          `Impossibile caricare la dashboard: ${error.message}`,
        )
        setLoading(false)
        return
      }

      const revenue = (
        paidOrdersResult.data ?? []
      ).reduce(
        (total, order) =>
          total + Number(order.total_amount),
        0,
      )

      setStats({
        customers: customersResult.count ?? 0,
        orders: ordersResult.count ?? 0,
        toProcess: toProcessResult.count ?? 0,
        revenue,
      })

      setRecentOrders(recentOrdersResult.data ?? [])
      setLoading(false)
    }

    void loadDashboard()

    return () => {
      isMounted = false
    }
  }, [])

  return (
    <>
      <header className="page-header">
        <div>
          <h2>Dashboard</h2>

          <p>Panoramica delle attività aziendali</p>
        </div>

        <button
          type="button"
          onClick={() => navigate('/orders')}
        >
          Nuovo ordine
        </button>
      </header>

      {errorMessage && (
        <p className="form-message error-message page-message">
          {errorMessage}
        </p>
      )}

      <section className="stats-grid">
        <StatCard
          title="Clienti totali"
          value={loading ? '—' : String(stats.customers)}
        />

        <StatCard
          title="Ordini totali"
          value={loading ? '—' : String(stats.orders)}
        />

        <StatCard
          title="Da elaborare"
          value={loading ? '—' : String(stats.toProcess)}
        />

        <StatCard
          title="Fatturato"
          value={
            loading
              ? '—'
              : formatCurrency(stats.revenue)
          }
        />
      </section>

      <section className="orders-section">
        <div className="section-header">
          <h3>Ultimi ordini</h3>

          <Link to="/orders">Visualizza tutti</Link>
        </div>

        <div className="table-container">
          {loading ? (
            <p className="table-message">
              Caricamento dashboard...
            </p>
          ) : recentOrders.length === 0 ? (
            <div className="empty-state">
              <h4>Nessun ordine presente</h4>

              <p>
                Crea il primo ordine dalla pagina Ordini.
              </p>
            </div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Codice</th>
                  <th>Cliente</th>
                  <th>Importo</th>
                  <th>Stato</th>
                  <th>Pagamento</th>
                </tr>
              </thead>

              <tbody>
                {recentOrders.map((order) => (
                  <tr key={order.id}>
                    <td>
                      {formatOrderNumber(
                        order.order_number,
                      )}
                    </td>

                    <td>
                      {order.customer?.company_name ??
                        'Cliente non disponibile'}
                    </td>

                    <td>
                      {formatCurrency(order.total_amount)}
                    </td>

                    <td>
                      <span
                        className={`badge ${getOrderStatusClass(
                          order.status,
                        )}`}
                      >
                        {orderStatusLabels[order.status]}
                      </span>
                    </td>

                    <td>
                      <span
                        className={`badge ${getPaymentStatusClass(
                          order.payment_status,
                        )}`}
                      >
                        {
                          paymentStatusLabels[
                            order.payment_status
                          ]
                        }
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </>
  )
}

export default DashboardPage