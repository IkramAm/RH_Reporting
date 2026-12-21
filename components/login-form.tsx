'use client'

import { useState, type FormEvent } from 'react'
import { AlertCircle, ArrowRight, Clock3, Eye, EyeOff, LockKeyhole, ShieldCheck, UserRound } from 'lucide-react'

export function LoginForm({ nextPath = '/', expired = false }: { nextPath?: string; expired?: boolean }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (pending) return
    setError('')
    setPending(true)
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      })
      const result = await response.json().catch(() => ({})) as { error?: string }
      if (!response.ok) {
        setError(result.error || 'Identifiant ou mot de passe incorrect.')
        setPending(false)
        return
      }
      window.location.replace(nextPath)
    } catch {
      setError('Connexion impossible. Vérifiez votre réseau puis réessayez.')
      setPending(false)
    }
  }

  return (
    <main className="login-shell">
      <div className="login-layout">
        <aside className="login-aside">
          <div className="login-aside-brand">
            <img src="/icon.svg" alt="" width={44} height={44} />
            <div>
              <b>Cap Conformité</b>
              <small>CENTRE DE GESTION CONTRATS</small>
            </div>
          </div>
          <div className="login-aside-copy">
            <h2>Le reporting du Pôle 1, en accès strictement privé.</h2>
            <p>Espace réservé à la Team Leader du Pôle 1 · ISLAND ESCAPE. L’analyse et l’export restent traités localement dans votre navigateur.</p>
          </div>
          <ul className="login-assurances">
            <li><ShieldCheck size={16}/>Session sécurisée avec expiration automatique</li>
            <li><LockKeyhole size={16}/>Aucun fichier envoyé sur un serveur</li>
            <li><EyeOff size={16}/>Aucune donnée conservée après fermeture</li>
          </ul>
          <span className="login-aside-foot">Reporting confidentiel · Pôle 1 · ISLAND ESCAPE</span>
        </aside>

        <section className="login-main">
          <span className="login-eyebrow"><ShieldCheck size={14}/>Accès privé</span>
          <h1>Connexion à l’espace</h1>
          <p className="login-subtitle">Saisissez vos identifiants pour accéder au reporting de conformité du Pôle 1.</p>

          {expired && (
            <div className="login-notice" role="status">
              <Clock3 size={16}/>
              <span>Votre session a expiré. Reconnectez-vous pour continuer.</span>
            </div>
          )}

          <form className="login-form" onSubmit={handleSubmit} noValidate>
            <label htmlFor="login-username">Identifiant</label>
            <div className="login-field">
              <UserRound size={16}/>
              <input
                id="login-username"
                name="username"
                type="text"
                value={username}
                onChange={event => { setUsername(event.target.value); if (error) setError('') }}
                placeholder="Votre identifiant"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                autoFocus
                disabled={pending}
                required
              />
            </div>

            <label htmlFor="login-password">Mot de passe</label>
            <div className="login-field">
              <LockKeyhole size={16}/>
              <input
                id="login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={event => { setPassword(event.target.value); if (error) setError('') }}
                placeholder="Votre mot de passe"
                autoComplete="current-password"
                disabled={pending}
                required
              />
              <button
                type="button"
                className="login-field-toggle"
                aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                aria-pressed={showPassword}
                onClick={() => setShowPassword(visible => !visible)}
                disabled={pending}
              >
                {showPassword ? <EyeOff size={16}/> : <Eye size={16}/>}
              </button>
            </div>

            {error && (
              <div className="login-error" role="alert">
                <AlertCircle size={16}/>
                <span>{error}</span>
              </div>
            )}

            <button type="submit" className="login-submit" disabled={pending || !username.trim() || !password}>
              {pending ? (
                <>
                  <ShieldCheck size={16}/>
                  Connexion en cours…
                </>
              ) : (
                <>
                  Se connecter
                  <ArrowRight size={16}/>
                </>
              )}
            </button>
          </form>

          <div className="login-footnote">
            <LockKeyhole size={13}/>
            <span>Connexion protégée · Traitement local des fichiers</span>
          </div>
        </section>
      </div>
      <p className="login-copyright">Cap Conformité · Reporting confidentiel Pôle 1</p>
    </main>
  )
}
