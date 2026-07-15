import {
  useEffect,
  useState,
  type FormEvent,
} from 'react'
import { supabase } from '../lib/supabase'
import type { Customer } from '../types/customer'
import type {
  Order,
  OrderStatus,
  PaymentStatus,
} from '../types/order'
import type { Product } from '../types/product'

type OrderItemForm = {
  rowId: string
  productId: string
  quantity: string
}

type OrderForm = {
  customerId: string
  status: OrderStatus
  notes: string
  items: OrderItemForm[]
}

type NormalizedOrderItem = {
  product_id: string
  quantity: number
}

type CheckoutResponse = {
  url?: string
  sessionId?: string
  error?: string
}

function createEmptyItem(): OrderItemForm {
  return {
    rowId: crypto.randomUUID(),
    productId: '',
    quantity: '1',
  }
}

function createInitialForm(): OrderForm {
  return {
    customerId: '',
    status: 'DRAFT',
    notes: '',
    items: [createEmptyItem()],
  }
}

const customerFields = `
  id,
  company_name,
  contact_name,
  email,
  phone,
  vat_number,
  created_at
`

const productFields = `
  id,
  name,
  description,
  price,
  active,
  created_at,
  updated_at
`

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
  ),
  items:order_items (
    id,
    product_id,
    product_name,
    quantity,
    unit_price,
    line_total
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

function formatDate(value: string) {
  return new Intl.DateTimeFormat('it-IT', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(value))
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

function getErrorMessage(error: unknown) {
  if (error instanceof Error) {
    return error.message
  }

  return 'Si è verificato un errore imprevisto.'
}

function OrdersPage() {
  const [orders, setOrders] = useState<Order[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [products, setProducts] = useState<Product[]>([])

  const [form, setForm] = useState<OrderForm>(
    createInitialForm,
  )

  const [showForm, setShowForm] = useState(false)

  const [editingOrderId, setEditingOrderId] =
    useState<string | null>(null)

  const [deletingOrderId, setDeletingOrderId] =
    useState<string | null>(null)

  const [payingOrderId, setPayingOrderId] =
    useState<string | null>(null)

  const [loadingData, setLoadingData] = useState(true)
  const [savingOrder, setSavingOrder] = useState(false)

  const [initialCheckoutResult] = useState<string | null>(
    () => {
      const searchParams = new URLSearchParams(
        window.location.search,
      )

      return searchParams.get('checkout')
    },
  )

  const [errorMessage, setErrorMessage] = useState(
    initialCheckoutResult === 'cancelled'
      ? 'Pagamento annullato. L’ordine è ancora in attesa di pagamento.'
      : '',
  )

  const [successMessage, setSuccessMessage] = useState(
    initialCheckoutResult === 'success'
      ? 'Pagamento completato con successo. L’ordine è stato aggiornato.'
      : '',
  )

  useEffect(() => {
    let isMounted = true

    async function loadData() {
      setLoadingData(true)

      const [
        customersResult,
        productsResult,
        ordersResult,
      ] = await Promise.all([
        supabase
          .from('customers')
          .select(customerFields)
          .order('company_name', {
            ascending: true,
          }),

        supabase
          .from('products')
          .select(productFields)
          .order('name', {
            ascending: true,
          })
          .overrideTypes<Product[], { merge: false }>(),

        supabase
          .from('orders')
          .select(orderFields)
          .order('created_at', {
            ascending: false,
          })
          .overrideTypes<Order[], { merge: false }>(),
      ])

      if (!isMounted) {
        return
      }

      const error =
        customersResult.error ??
        productsResult.error ??
        ordersResult.error

      if (error) {
        setErrorMessage(
          `Impossibile caricare i dati: ${error.message}`,
        )
        setLoadingData(false)
        return
      }

      setCustomers(
        (customersResult.data ?? []) as Customer[],
      )

      setProducts(productsResult.data ?? [])
      setOrders(ordersResult.data ?? [])
      setLoadingData(false)
    }

    void loadData()

    return () => {
      isMounted = false
    }
  }, [])

  useEffect(() => {
    if (!initialCheckoutResult) {
      return
    }

    const searchParams = new URLSearchParams(
      window.location.search,
    )

    searchParams.delete('checkout')
    searchParams.delete('session_id')

    const remainingParameters = searchParams.toString()

    const cleanUrl = remainingParameters
      ? `${window.location.pathname}?${remainingParameters}`
      : window.location.pathname

    window.history.replaceState(
      {},
      document.title,
      cleanUrl,
    )
  }, [initialCheckoutResult])

  function updateForm<K extends keyof OrderForm>(
    field: K,
    value: OrderForm[K],
  ) {
    setForm((currentForm) => ({
      ...currentForm,
      [field]: value,
    }))
  }

  function updateItem(
    rowId: string,
    field: 'productId' | 'quantity',
    value: string,
  ) {
    setForm((currentForm) => ({
      ...currentForm,

      items: currentForm.items.map((item) =>
        item.rowId === rowId
          ? {
              ...item,
              [field]: value,
            }
          : item,
      ),
    }))
  }

  function addItem() {
    setForm((currentForm) => ({
      ...currentForm,

      items: [
        ...currentForm.items,
        createEmptyItem(),
      ],
    }))
  }

  function removeItem(rowId: string) {
    setForm((currentForm) => {
      if (currentForm.items.length === 1) {
        return currentForm
      }

      return {
        ...currentForm,

        items: currentForm.items.filter(
          (item) => item.rowId !== rowId,
        ),
      }
    })
  }

  function openCreateForm() {
    setForm(createInitialForm())
    setEditingOrderId(null)
    setShowForm(true)
    setErrorMessage('')
    setSuccessMessage('')
  }

  function closeForm() {
    setForm(createInitialForm())
    setEditingOrderId(null)
    setShowForm(false)
    setErrorMessage('')
  }

  function startEditing(order: Order) {
    if (order.payment_status !== 'PENDING') {
      setErrorMessage(
        'Non puoi modificare un ordine il cui pagamento è già stato elaborato.',
      )
      return
    }

    setForm({
      customerId: order.customer_id,
      status: order.status,
      notes: order.notes ?? '',

      items:
        order.items.length > 0
          ? order.items.map((item) => ({
              rowId: crypto.randomUUID(),
              productId: item.product_id,
              quantity: String(item.quantity),
            }))
          : [createEmptyItem()],
    })

    setEditingOrderId(order.id)
    setShowForm(true)
    setErrorMessage('')
    setSuccessMessage('')

    window.scrollTo({
      top: 0,
      behavior: 'smooth',
    })
  }

  function getSelectedProduct(productId: string) {
    return products.find(
      (product) => product.id === productId,
    )
  }

  function calculateLineTotal(item: OrderItemForm) {
    const product = getSelectedProduct(item.productId)

    const quantity = Number.parseInt(
      item.quantity,
      10,
    )

    if (
      !product ||
      !Number.isInteger(quantity) ||
      quantity <= 0
    ) {
      return 0
    }

    return Number(product.price) * quantity
  }

  const previewTotal = form.items.reduce(
    (total, item) =>
      total + calculateLineTotal(item),
    0,
  )

  function validateItems():
    | NormalizedOrderItem[]
    | null {
    if (form.items.length === 0) {
      setErrorMessage(
        'L’ordine deve contenere almeno un prodotto.',
      )
      return null
    }

    const normalizedItems: NormalizedOrderItem[] = []

    for (const item of form.items) {
      const quantity = Number.parseInt(
        item.quantity,
        10,
      )

      if (!item.productId) {
        setErrorMessage(
          'Seleziona un prodotto per ogni riga.',
        )
        return null
      }

      if (
        !Number.isInteger(quantity) ||
        quantity <= 0
      ) {
        setErrorMessage(
          'Ogni quantità deve essere un numero intero maggiore di zero.',
        )
        return null
      }

      const selectedProduct = getSelectedProduct(
        item.productId,
      )

      if (!selectedProduct) {
        setErrorMessage(
          'Uno dei prodotti selezionati non esiste più.',
        )
        return null
      }

      if (!selectedProduct.active) {
        setErrorMessage(
          `Il prodotto “${selectedProduct.name}” non è attivo.`,
        )
        return null
      }

      normalizedItems.push({
        product_id: item.productId,
        quantity,
      })
    }

    const productIds = normalizedItems.map(
      (item) => item.product_id,
    )

    if (
      new Set(productIds).size !== productIds.length
    ) {
      setErrorMessage(
        'Lo stesso prodotto non può essere inserito più volte. Aumenta invece la quantità.',
      )
      return null
    }

    return normalizedItems
  }

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()

    setErrorMessage('')
    setSuccessMessage('')

    if (!form.customerId) {
      setErrorMessage('Seleziona un cliente.')
      return
    }

    const normalizedItems = validateItems()

    if (!normalizedItems) {
      return
    }

    setSavingOrder(true)

    const { data: savedOrderId, error: saveError } =
      await supabase.rpc('save_order_with_items', {
        p_order_id: editingOrderId,
        p_customer_id: form.customerId,
        p_status: form.status,
        p_notes: form.notes.trim(),
        p_items: normalizedItems,
      })

    if (saveError) {
      setSavingOrder(false)

      setErrorMessage(
        `Impossibile salvare l’ordine: ${saveError.message}`,
      )
      return
    }

    if (typeof savedOrderId !== 'string') {
      setSavingOrder(false)

      setErrorMessage(
        'Il database non ha restituito un identificativo valido.',
      )
      return
    }

    const { data: savedOrder, error: loadError } =
      await supabase
        .from('orders')
        .select(orderFields)
        .eq('id', savedOrderId)
        .single()
        .overrideTypes<Order, { merge: false }>()

    setSavingOrder(false)

    if (loadError) {
      setErrorMessage(
        `Ordine salvato, ma impossibile ricaricarlo: ${loadError.message}`,
      )
      return
    }

    if (editingOrderId) {
      setOrders((currentOrders) =>
        currentOrders.map((order) =>
          order.id === savedOrder.id
            ? savedOrder
            : order,
        ),
      )

      setSuccessMessage(
        'Ordine modificato correttamente.',
      )
    } else {
      setOrders((currentOrders) => [
        savedOrder,
        ...currentOrders,
      ])

      setSuccessMessage(
        'Ordine creato correttamente.',
      )
    }

    setForm(createInitialForm())
    setEditingOrderId(null)
    setShowForm(false)
  }

  async function startCheckout(order: Order) {
    setErrorMessage('')
    setSuccessMessage('')

    if (order.payment_status !== 'PENDING') {
      setErrorMessage(
        'Questo ordine non è disponibile per il pagamento.',
      )
      return
    }

    if (
      order.status !== 'CONFIRMED' &&
      order.status !== 'PROCESSING'
    ) {
      setErrorMessage(
        'Prima del pagamento devi confermare l’ordine.',
      )
      return
    }

    if (order.items.length === 0) {
      setErrorMessage(
        'L’ordine deve contenere almeno un prodotto.',
      )
      return
    }

    setPayingOrderId(order.id)

    try {
      const { data, error } =
        await supabase.functions.invoke(
          'create-checkout-session',
          {
            body: {
              orderId: order.id,
            },
          },
        )

      if (error) {
        setErrorMessage(
          `Impossibile avviare il pagamento: ${error.message}`,
        )
        return
      }

      const checkoutResponse =
        data as CheckoutResponse | null

      if (checkoutResponse?.error) {
        setErrorMessage(checkoutResponse.error)
        return
      }

      if (!checkoutResponse?.url) {
        setErrorMessage(
          'Stripe non ha restituito la pagina di pagamento.',
        )
        return
      }

      window.location.assign(checkoutResponse.url)
    } catch (error) {
      setErrorMessage(
        `Impossibile avviare il pagamento: ${getErrorMessage(
          error,
        )}`,
      )
    } finally {
      setPayingOrderId(null)
    }
  }

  async function deleteOrder(order: Order) {
    setErrorMessage('')
    setSuccessMessage('')

    if (order.payment_status !== 'PENDING') {
      setErrorMessage(
        'Non è possibile eliminare un ordine il cui pagamento è già stato elaborato.',
      )
      return
    }

    const orderCode = formatOrderNumber(
      order.order_number,
    )

    const confirmed = window.confirm(
      `Vuoi eliminare definitivamente l’ordine ${orderCode}?`,
    )

    if (!confirmed) {
      return
    }

    setDeletingOrderId(order.id)

    const { error } = await supabase
      .from('orders')
      .delete()
      .eq('id', order.id)

    setDeletingOrderId(null)

    if (error) {
      setErrorMessage(
        `Impossibile eliminare l’ordine: ${error.message}`,
      )
      return
    }

    setOrders((currentOrders) =>
      currentOrders.filter(
        (currentOrder) =>
          currentOrder.id !== order.id,
      ),
    )

    if (editingOrderId === order.id) {
      closeForm()
    }

    setSuccessMessage(
      'Ordine eliminato correttamente.',
    )
  }

  const activeProducts = products.filter(
    (product) => product.active,
  )

  return (
    <>
      <header className="page-header">
        <div>
          <h2>Ordini</h2>

          <p>
            Gestisci ordini, prodotti e pagamenti
          </p>
        </div>

        {!showForm && (
          <button
            type="button"
            onClick={openCreateForm}
            disabled={
              customers.length === 0 ||
              activeProducts.length === 0
            }
          >
            Nuovo ordine
          </button>
        )}
      </header>

      {customers.length === 0 && !loadingData && (
        <p className="form-message warning-message page-message">
          Prima di creare un ordine devi inserire almeno un
          cliente.
        </p>
      )}

      {activeProducts.length === 0 && !loadingData && (
        <p className="form-message warning-message page-message">
          Prima di creare un ordine devi inserire almeno un
          prodotto attivo.
        </p>
      )}

      {showForm && (
        <section className="customer-form-section">
          <div className="section-header">
            <div>
              <h3>
                {editingOrderId
                  ? 'Modifica ordine'
                  : 'Crea un nuovo ordine'}
              </h3>

              <p>
                Aggiungi prodotti e quantità. Il totale
                sarà calcolato automaticamente.
              </p>
            </div>
          </div>

          <form
            className="customer-form"
            onSubmit={handleSubmit}
          >
            <div className="customer-form-grid">
              <div className="form-group">
                <label htmlFor="order-customer">
                  Cliente *
                </label>

                <select
                  id="order-customer"
                  value={form.customerId}
                  onChange={(event) =>
                    updateForm(
                      'customerId',
                      event.target.value,
                    )
                  }
                  required
                >
                  <option value="">
                    Seleziona un cliente
                  </option>

                  {customers.map((customer) => (
                    <option
                      key={customer.id}
                      value={customer.id}
                    >
                      {customer.company_name} —{' '}
                      {customer.contact_name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label htmlFor="order-status">
                  Stato *
                </label>

                <select
                  id="order-status"
                  value={form.status}
                  onChange={(event) =>
                    updateForm(
                      'status',
                      event.target.value as OrderStatus,
                    )
                  }
                  required
                >
                  <option value="DRAFT">Bozza</option>

                  <option value="CONFIRMED">
                    Confermato
                  </option>

                  <option value="PROCESSING">
                    In lavorazione
                  </option>

                  <option value="COMPLETED">
                    Completato
                  </option>

                  <option value="CANCELLED">
                    Annullato
                  </option>
                </select>
              </div>

              <div className="form-group full-width-field">
                <label htmlFor="order-notes">
                  Note
                </label>

                <textarea
                  id="order-notes"
                  rows={3}
                  value={form.notes}
                  onChange={(event) =>
                    updateForm(
                      'notes',
                      event.target.value,
                    )
                  }
                  placeholder="Informazioni aggiuntive sull’ordine"
                />
              </div>
            </div>

            <section className="order-items-section">
              <div className="order-items-header">
                <div>
                  <h4>Prodotti dell’ordine</h4>

                  <p>
                    Ogni prodotto può comparire una sola
                    volta.
                  </p>
                </div>

                <button
                  type="button"
                  className="secondary-action"
                  onClick={addItem}
                >
                  Aggiungi prodotto
                </button>
              </div>

              <div className="order-items-list">
                {form.items.map((item, index) => {
                  const selectedProduct =
                    getSelectedProduct(item.productId)

                  const lineTotal =
                    calculateLineTotal(item)

                  return (
                    <div
                      className="order-item-row"
                      key={item.rowId}
                    >
                      <div className="form-group">
                        <label
                          htmlFor={`product-${item.rowId}`}
                        >
                          Prodotto {index + 1} *
                        </label>

                        <select
                          id={`product-${item.rowId}`}
                          value={item.productId}
                          onChange={(event) =>
                            updateItem(
                              item.rowId,
                              'productId',
                              event.target.value,
                            )
                          }
                          required
                        >
                          <option value="">
                            Seleziona un prodotto
                          </option>

                          {products.map((product) => (
                            <option
                              key={product.id}
                              value={product.id}
                              disabled={!product.active}
                            >
                              {product.name} —{' '}
                              {formatCurrency(
                                Number(product.price),
                              )}
                              {!product.active
                                ? ' — Non attivo'
                                : ''}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="form-group quantity-field">
                        <label
                          htmlFor={`quantity-${item.rowId}`}
                        >
                          Quantità *
                        </label>

                        <input
                          id={`quantity-${item.rowId}`}
                          type="number"
                          min="1"
                          step="1"
                          value={item.quantity}
                          onChange={(event) =>
                            updateItem(
                              item.rowId,
                              'quantity',
                              event.target.value,
                            )
                          }
                          required
                        />
                      </div>

                      <div className="order-item-price">
                        <span>Prezzo unitario</span>

                        <strong>
                          {selectedProduct
                            ? formatCurrency(
                                Number(
                                  selectedProduct.price,
                                ),
                              )
                            : '—'}
                        </strong>
                      </div>

                      <div className="order-item-price">
                        <span>Totale riga</span>

                        <strong>
                          {formatCurrency(lineTotal)}
                        </strong>
                      </div>

                      <button
                        type="button"
                        className="remove-item-action"
                        onClick={() =>
                          removeItem(item.rowId)
                        }
                        disabled={
                          form.items.length === 1
                        }
                      >
                        Rimuovi
                      </button>
                    </div>
                  )
                })}
              </div>

              <div className="order-total-preview">
                <span>Totale ordine</span>

                <strong>
                  {formatCurrency(previewTotal)}
                </strong>
              </div>
            </section>

            {errorMessage && (
              <p className="form-message error-message">
                {errorMessage}
              </p>
            )}

            <div className="customer-form-actions">
              <button
                type="button"
                className="secondary-action"
                onClick={closeForm}
                disabled={savingOrder}
              >
                Annulla
              </button>

              <button
                type="submit"
                className="primary-action"
                disabled={savingOrder}
              >
                {savingOrder
                  ? 'Salvataggio in corso...'
                  : editingOrderId
                    ? 'Salva modifiche'
                    : 'Salva ordine'}
              </button>
            </div>
          </form>
        </section>
      )}

      {!showForm && errorMessage && (
        <p className="form-message error-message page-message">
          {errorMessage}
        </p>
      )}

      {successMessage && (
        <p className="form-message success-message page-message">
          {successMessage}
        </p>
      )}

      <section className="orders-section">
        <div className="section-header">
          <h3>Elenco ordini</h3>

          <span className="record-count">
            {orders.length}{' '}
            {orders.length === 1 ? 'ordine' : 'ordini'}
          </span>
        </div>

        <div className="table-container">
          {loadingData ? (
            <p className="table-message">
              Caricamento ordini...
            </p>
          ) : orders.length === 0 ? (
            <div className="empty-state">
              <h4>Nessun ordine presente</h4>

              <p>
                Crea il primo ordine selezionando cliente e
                prodotti.
              </p>
            </div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Codice</th>
                  <th>Cliente</th>
                  <th>Prodotti</th>
                  <th>Importo</th>
                  <th>Stato</th>
                  <th>Pagamento</th>
                  <th>Data</th>
                  <th>Azioni</th>
                </tr>
              </thead>

              <tbody>
                {orders.map((order) => (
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
                      {order.items.length > 0
                        ? order.items
                            .map(
                              (item) =>
                                `${item.product_name} × ${item.quantity}`,
                            )
                            .join(', ')
                        : 'Nessun prodotto'}
                    </td>

                    <td>
                      {formatCurrency(
                        Number(order.total_amount),
                      )}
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

                    <td>{formatDate(order.created_at)}</td>

                    <td>
                      <div className="table-actions">
                        {order.payment_status ===
                          'PENDING' &&
                          (order.status ===
                            'CONFIRMED' ||
                            order.status ===
                              'PROCESSING') &&
                          order.items.length > 0 && (
                            <button
                              type="button"
                              className="payment-action"
                              onClick={() =>
                                void startCheckout(
                                  order,
                                )
                              }
                              disabled={
                                payingOrderId ===
                                order.id
                              }
                            >
                              {payingOrderId === order.id
                                ? 'Apertura...'
                                : 'Paga con Stripe'}
                            </button>
                          )}

                        <button
                          type="button"
                          className="edit-action"
                          onClick={() =>
                            startEditing(order)
                          }
                          disabled={
                            order.payment_status !==
                            'PENDING'
                          }
                          title={
                            order.payment_status !==
                            'PENDING'
                              ? 'Gli ordini con pagamento elaborato non possono essere modificati.'
                              : 'Modifica ordine'
                          }
                        >
                          Modifica
                        </button>

                        <button
                          type="button"
                          className="delete-action"
                          onClick={() =>
                            void deleteOrder(order)
                          }
                          disabled={
                            deletingOrderId ===
                              order.id ||
                            order.payment_status !==
                              'PENDING'
                          }
                          title={
                            order.payment_status !==
                            'PENDING'
                              ? 'Gli ordini con pagamento elaborato non possono essere eliminati.'
                              : 'Elimina ordine'
                          }
                        >
                          {order.payment_status !==
                          'PENDING'
                            ? 'Non eliminabile'
                            : deletingOrderId ===
                                order.id
                              ? 'Eliminazione...'
                              : 'Elimina'}
                        </button>
                      </div>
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

export default OrdersPage