import {
  useEffect,
  useState,
  type FormEvent,
} from 'react'
import { supabase } from '../lib/supabase'
import type { Product } from '../types/product'

type ProductForm = {
  name: string
  description: string
  price: string
  active: boolean
}

const initialForm: ProductForm = {
  name: '',
  description: '',
  price: '',
  active: true,
}

const productFields = `
  id,
  name,
  description,
  price,
  active,
  created_at,
  updated_at
`

function formatCurrency(value: number) {
  return new Intl.NumberFormat('it-IT', {
    style: 'currency',
    currency: 'EUR',
  }).format(value)
}

function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([])
  const [form, setForm] = useState<ProductForm>(initialForm)

  const [showForm, setShowForm] = useState(false)

  const [editingProductId, setEditingProductId] =
    useState<string | null>(null)

  const [deletingProductId, setDeletingProductId] =
    useState<string | null>(null)

  const [loadingProducts, setLoadingProducts] =
    useState(true)

  const [savingProduct, setSavingProduct] =
    useState(false)

  const [errorMessage, setErrorMessage] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  useEffect(() => {
    let isMounted = true

    async function loadProducts() {
      setLoadingProducts(true)
      setErrorMessage('')

      const { data, error } = await supabase
        .from('products')
        .select(productFields)
        .order('created_at', {
          ascending: false,
        })
        .overrideTypes<Product[], { merge: false }>()

      if (!isMounted) {
        return
      }

      if (error) {
        setErrorMessage(
          `Impossibile caricare i prodotti: ${error.message}`,
        )

        setLoadingProducts(false)
        return
      }

      setProducts(data ?? [])
      setLoadingProducts(false)
    }

    void loadProducts()

    return () => {
      isMounted = false
    }
  }, [])

  function updateForm<K extends keyof ProductForm>(
    field: K,
    value: ProductForm[K],
  ) {
    setForm((currentForm) => ({
      ...currentForm,
      [field]: value,
    }))
  }

  function openCreateForm() {
    setForm(initialForm)
    setEditingProductId(null)
    setShowForm(true)
    setErrorMessage('')
    setSuccessMessage('')
  }

  function closeForm() {
    setForm(initialForm)
    setEditingProductId(null)
    setShowForm(false)
    setErrorMessage('')
  }

  function startEditing(product: Product) {
    setForm({
      name: product.name,
      description: product.description ?? '',
      price: String(product.price),
      active: product.active,
    })

    setEditingProductId(product.id)
    setShowForm(true)
    setErrorMessage('')
    setSuccessMessage('')

    window.scrollTo({
      top: 0,
      behavior: 'smooth',
    })
  }

  function getDatabaseErrorMessage(
    errorCode: string | undefined,
    fallbackMessage: string,
  ) {
    if (errorCode === '23505') {
      return 'Esiste già un prodotto con questo nome.'
    }

    return fallbackMessage
  }

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()

    setErrorMessage('')
    setSuccessMessage('')

    if (!form.name.trim()) {
      setErrorMessage('Inserisci il nome del prodotto.')
      return
    }

    const normalizedPrice = form.price.replace(',', '.')

    const price = Number.parseFloat(normalizedPrice)

    if (!Number.isFinite(price) || price < 0) {
      setErrorMessage(
        'Inserisci un prezzo valido, maggiore o uguale a zero.',
      )
      return
    }

    const productData = {
      name: form.name.trim(),
      description: form.description.trim() || null,
      price,
      active: form.active,
    }

    setSavingProduct(true)

    if (editingProductId) {
      const { data, error } = await supabase
        .from('products')
        .update(productData)
        .eq('id', editingProductId)
        .select(productFields)
        .single()
        .overrideTypes<Product, { merge: false }>()

      setSavingProduct(false)

      if (error) {
        setErrorMessage(
          getDatabaseErrorMessage(
            error.code,
            `Impossibile modificare il prodotto: ${error.message}`,
          ),
        )

        return
      }

      setProducts((currentProducts) =>
        currentProducts.map((product) =>
          product.id === data.id ? data : product,
        ),
      )

      setForm(initialForm)
      setEditingProductId(null)
      setShowForm(false)

      setSuccessMessage(
        'Prodotto modificato correttamente.',
      )

      return
    }

    const { data, error } = await supabase
      .from('products')
      .insert(productData)
      .select(productFields)
      .single()
      .overrideTypes<Product, { merge: false }>()

    setSavingProduct(false)

    if (error) {
      setErrorMessage(
        getDatabaseErrorMessage(
          error.code,
          `Impossibile creare il prodotto: ${error.message}`,
        ),
      )

      return
    }

    setProducts((currentProducts) => [
      data,
      ...currentProducts,
    ])

    setForm(initialForm)
    setShowForm(false)

    setSuccessMessage(
      'Prodotto creato correttamente.',
    )
  }

  async function toggleProductStatus(product: Product) {
    setErrorMessage('')
    setSuccessMessage('')

    const { data, error } = await supabase
      .from('products')
      .update({
        active: !product.active,
      })
      .eq('id', product.id)
      .select(productFields)
      .single()
      .overrideTypes<Product, { merge: false }>()

    if (error) {
      setErrorMessage(
        `Impossibile aggiornare lo stato del prodotto: ${error.message}`,
      )

      return
    }

    setProducts((currentProducts) =>
      currentProducts.map((currentProduct) =>
        currentProduct.id === data.id
          ? data
          : currentProduct,
      ),
    )

    setSuccessMessage(
      data.active
        ? 'Prodotto riattivato correttamente.'
        : 'Prodotto disattivato correttamente.',
    )
  }

  async function deleteProduct(product: Product) {
    const confirmed = window.confirm(
      `Vuoi eliminare definitivamente il prodotto “${product.name}”?`,
    )

    if (!confirmed) {
      return
    }

    setErrorMessage('')
    setSuccessMessage('')
    setDeletingProductId(product.id)

    const { error } = await supabase
      .from('products')
      .delete()
      .eq('id', product.id)

    setDeletingProductId(null)

    if (error) {
      setErrorMessage(
        `Impossibile eliminare il prodotto: ${error.message}`,
      )

      return
    }

    setProducts((currentProducts) =>
      currentProducts.filter(
        (currentProduct) =>
          currentProduct.id !== product.id,
      ),
    )

    if (editingProductId === product.id) {
      closeForm()
    }

    setSuccessMessage(
      'Prodotto eliminato correttamente.',
    )
  }

  return (
    <>
      <header className="page-header">
        <div>
          <h2>Prodotti</h2>

          <p>
            Gestisci prodotti e servizi disponibili
          </p>
        </div>

        {!showForm && (
          <button
            type="button"
            onClick={openCreateForm}
          >
            Nuovo prodotto
          </button>
        )}
      </header>

      {showForm && (
        <section className="customer-form-section">
          <div className="section-header">
            <div>
              <h3>
                {editingProductId
                  ? 'Modifica prodotto'
                  : 'Inserisci un nuovo prodotto'}
              </h3>

              <p>
                Puoi utilizzare questa sezione anche per
                servizi e pacchetti commerciali.
              </p>
            </div>
          </div>

          <form
            className="customer-form"
            onSubmit={handleSubmit}
          >
            <div className="customer-form-grid">
              <div className="form-group">
                <label htmlFor="product-name">
                  Nome *
                </label>

                <input
                  id="product-name"
                  type="text"
                  value={form.name}
                  onChange={(event) =>
                    updateForm(
                      'name',
                      event.target.value,
                    )
                  }
                  placeholder="Pacchetto Premium"
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="product-price">
                  Prezzo *
                </label>

                <input
                  id="product-price"
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.price}
                  onChange={(event) =>
                    updateForm(
                      'price',
                      event.target.value,
                    )
                  }
                  placeholder="450.00"
                  required
                />
              </div>

              <div className="form-group full-width-field">
                <label htmlFor="product-description">
                  Descrizione
                </label>

                <textarea
                  id="product-description"
                  rows={4}
                  value={form.description}
                  onChange={(event) =>
                    updateForm(
                      'description',
                      event.target.value,
                    )
                  }
                  placeholder="Descrizione del prodotto o servizio"
                />
              </div>

              <div className="form-group full-width-field">
                <label className="checkbox-field">
                  <input
                    type="checkbox"
                    checked={form.active}
                    onChange={(event) =>
                      updateForm(
                        'active',
                        event.target.checked,
                      )
                    }
                  />

                  <span>Prodotto attivo</span>
                </label>
              </div>
            </div>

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
                disabled={savingProduct}
              >
                Annulla
              </button>

              <button
                type="submit"
                className="primary-action"
                disabled={savingProduct}
              >
                {savingProduct
                  ? 'Salvataggio in corso...'
                  : editingProductId
                    ? 'Salva modifiche'
                    : 'Salva prodotto'}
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
          <h3>Catalogo</h3>

          <span className="record-count">
            {products.length}{' '}
            {products.length === 1
              ? 'prodotto'
              : 'prodotti'}
          </span>
        </div>

        <div className="table-container">
          {loadingProducts ? (
            <p className="table-message">
              Caricamento prodotti...
            </p>
          ) : products.length === 0 ? (
            <div className="empty-state">
              <h4>Nessun prodotto presente</h4>

              <p>
                Premi “Nuovo prodotto” per inserire il
                primo elemento del catalogo.
              </p>
            </div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Prodotto</th>
                  <th>Descrizione</th>
                  <th>Prezzo</th>
                  <th>Stato</th>
                  <th>Azioni</th>
                </tr>
              </thead>

              <tbody>
                {products.map((product) => (
                  <tr key={product.id}>
                    <td>{product.name}</td>

                    <td>
                      {product.description ?? '—'}
                    </td>

                    <td>
                      {formatCurrency(product.price)}
                    </td>

                    <td>
                      <span
                        className={`badge ${
                          product.active
                            ? 'paid'
                            : 'draft'
                        }`}
                      >
                        {product.active
                          ? 'Attivo'
                          : 'Non attivo'}
                      </span>
                    </td>

                    <td>
                      <div className="table-actions">
                        <button
                          type="button"
                          className="edit-action"
                          onClick={() =>
                            startEditing(product)
                          }
                        >
                          Modifica
                        </button>

                        <button
                          type="button"
                          className="status-action"
                          onClick={() =>
                            void toggleProductStatus(
                              product,
                            )
                          }
                        >
                          {product.active
                            ? 'Disattiva'
                            : 'Riattiva'}
                        </button>

                        <button
                          type="button"
                          className="delete-action"
                          onClick={() =>
                            void deleteProduct(product)
                          }
                          disabled={
                            deletingProductId === product.id
                          }
                        >
                          {deletingProductId === product.id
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

export default ProductsPage