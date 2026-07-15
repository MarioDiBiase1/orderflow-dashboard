import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { supabase } from '../lib/supabase'

function RegisterPage() {
  const navigate = useNavigate()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()

    setErrorMessage('')
    setSuccessMessage('')

    if (password.length < 8) {
      setErrorMessage(
        'La password deve contenere almeno 8 caratteri.',
      )
      return
    }

    if (password !== confirmPassword) {
      setErrorMessage('Le due password non coincidono.')
      return
    }

    setLoading(true)

    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
    })

    setLoading(false)

    if (error) {
      setErrorMessage(error.message)
      return
    }

    if (data.session) {
      navigate('/', {
        replace: true,
      })
      return
    }

    setSuccessMessage(
      'Registrazione completata. Controlla la tua email e conferma l’account prima di accedere.',
    )
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-logo">OrderFlow</div>

        <h1>Crea un account</h1>

        <p className="auth-description">
          Registrati per accedere alla piattaforma.
        </p>

        <form onSubmit={handleSubmit} className="auth-form">
          <div className="form-group">
            <label htmlFor="register-email">Email</label>

            <input
              id="register-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="nome@azienda.it"
              autoComplete="email"
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="register-password">
              Password
            </label>

            <input
              id="register-password"
              type="password"
              value={password}
              onChange={(event) =>
                setPassword(event.target.value)
              }
              placeholder="Almeno 8 caratteri"
              autoComplete="new-password"
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="confirm-password">
              Conferma password
            </label>

            <input
              id="confirm-password"
              type="password"
              value={confirmPassword}
              onChange={(event) =>
                setConfirmPassword(event.target.value)
              }
              placeholder="Ripeti la password"
              autoComplete="new-password"
              required
            />
          </div>

          {errorMessage && (
            <p className="form-message error-message">
              {errorMessage}
            </p>
          )}

          {successMessage && (
            <p className="form-message success-message">
              {successMessage}
            </p>
          )}

          <button
            type="submit"
            className="auth-button"
            disabled={loading}
          >
            {loading
              ? 'Registrazione in corso...'
              : 'Registrati'}
          </button>
        </form>

        <p className="auth-footer">
          Hai già un account?{' '}
          <Link to="/login">Accedi</Link>
        </p>
      </div>
    </div>
  )
}

export default RegisterPage