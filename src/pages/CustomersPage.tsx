import {
  useEffect,
  useState,
  type FormEvent,
} from 'react'
import { supabase } from '../lib/supabase'
import type { Customer } from '../types/customer'

type CustomerForm = {
  companyName: string
  contactName: string
  email: string
  phone: string
  vatNumber: string
}

const initialForm: CustomerForm = {
  companyName: '',
  contactName: '',
  email: '',
  phone: '',
  vatNumber: '',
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

function CustomersPage() {
  const [customers, setCustomers] = useState<Customer[]>([])
  const [form, setForm] = useState<CustomerForm>(initialForm)

  const [showForm, setShowForm] = useState(false)
  const [editingCustomerId, setEditingCustomerId] =
    useState<string | null>(null)
  const [deletingCustomerId, setDeletingCustomerId] =
    useState<string | null>(null)

  const [loadingCustomers, setLoadingCustomers] =
    useState(true)
  const [savingCustomer, setSavingCustomer] =
    useState(false)

  const [errorMessage, setErrorMessage] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  useEffect(() => {
    let isMounted = true

    async function loadCustomers() {
      setLoadingCustomers(true)
      setErrorMessage('')

      const { data, error } = await supabase
        .from('customers')
        .select(customerFields)
        .order('created_at', {
          ascending: false,
        })

      if (!isMounted) {
        return
      }

      if (error) {
        setErrorMessage(
          `Impossibile caricare i clienti: ${error.message}`,
        )
        setLoadingCustomers(false)
        return
      }

      setCustomers((data ?? []) as Customer[])
      setLoadingCustomers(false)
    }

    void loadCustomers()

    return () => {
      isMounted = false
    }
  }, [])

  function updateForm(
    field: keyof CustomerForm,
    value: string,
  ) {
    setForm((currentForm) => ({
      ...currentForm,
      [field]: value,
    }))
  }

  function openCreateForm() {
    setForm(initialForm)
    setEditingCustomerId(null)
    setShowForm(true)
    setErrorMessage('')
    setSuccessMessage('')
  }

  function closeForm() {
    setForm(initialForm)
    setEditingCustomerId(null)
    setShowForm(false)
    setErrorMessage('')
  }

  function startEditing(customer: Customer) {
    setForm({
      companyName: customer.company_name,
      contactName: customer.contact_name,
      email: customer.email,
      phone: customer.phone ?? '',
      vatNumber: customer.vat_number ?? '',
    })

    setEditingCustomerId(customer.id)
    setShowForm(true)
    setErrorMessage('')
    setSuccessMessage('')

    window.scrollTo({
      top: 0,
      behavior: 'smooth',
    })
  }

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()

    setErrorMessage('')
    setSuccessMessage('')

    if (
      !form.companyName.trim() ||
      !form.contactName.trim() ||
      !form.email.trim()
    ) {
      setErrorMessage(
        'Compila azienda, referente ed email.',
      )
      return
    }

    setSavingCustomer(true)

    const customerData = {
      company_name: form.companyName.trim(),
      contact_name: form.contactName.trim(),
      email: form.email.trim(),
      phone: form.phone.trim() || null,
      vat_number: form.vatNumber.trim() || null,
    }

    if (editingCustomerId) {
      const { data, error } = await supabase
        .from('customers')
        .update(customerData)
        .eq('id', editingCustomerId)
        .select(customerFields)
        .single()

      setSavingCustomer(false)

      if (error) {
        setErrorMessage(
          `Impossibile modificare il cliente: ${error.message}`,
        )
        return
      }

      const updatedCustomer = data as Customer

      setCustomers((currentCustomers) =>
        currentCustomers.map((customer) =>
          customer.id === updatedCustomer.id
            ? updatedCustomer
            : customer,
        ),
      )

      setForm(initialForm)
      setEditingCustomerId(null)
      setShowForm(false)
      setSuccessMessage('Cliente modificato correttamente.')
      return
    }

    const { data, error } = await supabase
      .from('customers')
      .insert(customerData)
      .select(customerFields)
      .single()

    setSavingCustomer(false)

    if (error) {
      setErrorMessage(
        `Impossibile creare il cliente: ${error.message}`,
      )
      return
    }

    const createdCustomer = data as Customer

    setCustomers((currentCustomers) => [
      createdCustomer,
      ...currentCustomers,
    ])

    setForm(initialForm)
    setShowForm(false)
    setSuccessMessage('Cliente creato correttamente.')
  }

  async function deleteCustomer(customer: Customer) {
    const confirmed = window.confirm(
      `Vuoi eliminare il cliente “${customer.company_name}”?`,
    )

    if (!confirmed) {
      return
    }

    setErrorMessage('')
    setSuccessMessage('')
    setDeletingCustomerId(customer.id)

    const { error } = await supabase
      .from('customers')
      .delete()
      .eq('id', customer.id)

    setDeletingCustomerId(null)

    if (error) {
      setErrorMessage(
        `Impossibile eliminare il cliente: ${error.message}`,
      )
      return
    }

    setCustomers((currentCustomers) =>
      currentCustomers.filter(
        (currentCustomer) =>
          currentCustomer.id !== customer.id,
      ),
    )

    if (editingCustomerId === customer.id) {
      closeForm()
    }

    setSuccessMessage('Cliente eliminato correttamente.')
  }

  return (
    <>
      <header className="page-header">
        <div>
          <h2>Clienti</h2>

          <p>
            Gestisci i clienti registrati nella piattaforma
          </p>
        </div>

        {!showForm && (
          <button type="button" onClick={openCreateForm}>
            Nuovo cliente
          </button>
        )}
      </header>

      {showForm && (
        <section className="customer-form-section">
          <div className="section-header">
            <div>
              <h3>
                {editingCustomerId
                  ? 'Modifica cliente'
                  : 'Inserisci un nuovo cliente'}
              </h3>

              <p>
                I campi contrassegnati con * sono
                obbligatori.
              </p>
            </div>
          </div>

          <form
            className="customer-form"
            onSubmit={handleSubmit}
          >
            <div className="customer-form-grid">
              <div className="form-group">
                <label htmlFor="company-name">
                  Azienda *
                </label>

                <input
                  id="company-name"
                  type="text"
                  value={form.companyName}
                  onChange={(event) =>
                    updateForm(
                      'companyName',
                      event.target.value,
                    )
                  }
                  placeholder="Hotel Roma"
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="contact-name">
                  Referente *
                </label>

                <input
                  id="contact-name"
                  type="text"
                  value={form.contactName}
                  onChange={(event) =>
                    updateForm(
                      'contactName',
                      event.target.value,
                    )
                  }
                  placeholder="Luca Rossi"
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="customer-email">
                  Email *
                </label>

                <input
                  id="customer-email"
                  type="email"
                  value={form.email}
                  onChange={(event) =>
                    updateForm(
                      'email',
                      event.target.value,
                    )
                  }
                  placeholder="cliente@azienda.it"
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="customer-phone">
                  Telefono
                </label>

                <input
                  id="customer-phone"
                  type="tel"
                  value={form.phone}
                  onChange={(event) =>
                    updateForm(
                      'phone',
                      event.target.value,
                    )
                  }
                  placeholder="333 1234567"
                />
              </div>

              <div className="form-group">
                <label htmlFor="vat-number">
                  Partita IVA
                </label>

                <input
                  id="vat-number"
                  type="text"
                  value={form.vatNumber}
                  onChange={(event) =>
                    updateForm(
                      'vatNumber',
                      event.target.value,
                    )
                  }
                  placeholder="IT12345678901"
                />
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
                disabled={savingCustomer}
              >
                Annulla
              </button>

              <button
                type="submit"
                className="primary-action"
                disabled={savingCustomer}
              >
                {savingCustomer
                  ? 'Salvataggio in corso...'
                  : editingCustomerId
                    ? 'Salva modifiche'
                    : 'Salva cliente'}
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
          <h3>Elenco clienti</h3>

          <span className="record-count">
            {customers.length}{' '}
            {customers.length === 1
              ? 'cliente'
              : 'clienti'}
          </span>
        </div>

        <div className="table-container">
          {loadingCustomers ? (
            <p className="table-message">
              Caricamento clienti...
            </p>
          ) : customers.length === 0 ? (
            <div className="empty-state">
              <h4>Nessun cliente presente</h4>

              <p>
                Premi “Nuovo cliente” per inserire il
                primo cliente nel database.
              </p>
            </div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Azienda</th>
                  <th>Referente</th>
                  <th>Email</th>
                  <th>Telefono</th>
                  <th>Partita IVA</th>
                  <th>Azioni</th>
                </tr>
              </thead>

              <tbody>
                {customers.map((customer) => (
                  <tr key={customer.id}>
                    <td>{customer.company_name}</td>
                    <td>{customer.contact_name}</td>
                    <td>{customer.email}</td>
                    <td>{customer.phone ?? '—'}</td>
                    <td>{customer.vat_number ?? '—'}</td>

                    <td>
                      <div className="table-actions">
                        <button
                          type="button"
                          className="edit-action"
                          onClick={() =>
                            startEditing(customer)
                          }
                        >
                          Modifica
                        </button>

                        <button
                          type="button"
                          className="delete-action"
                          onClick={() =>
                            void deleteCustomer(customer)
                          }
                          disabled={
                            deletingCustomerId === customer.id
                          }
                        >
                          {deletingCustomerId === customer.id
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

export default CustomersPage