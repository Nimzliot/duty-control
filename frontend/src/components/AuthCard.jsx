import { Link } from "react-router-dom";

export function AuthCard({
  title,
  subtitle,
  buttonLabel,
  footerText,
  footerLinkLabel,
  footerLinkTo,
  formState,
  onChange,
  onSubmit,
  error,
  success,
  busy,
}) {
  return (
    <div className="page-shell auth-shell">
      <div className="ambient-orb ambient-orb-one" />
      <div className="ambient-orb ambient-orb-two" />

      <div className="auth-card">
        <div className="auth-copy">
          <p className="eyebrow">AI Based Monitoring</p>
          <h1>{title}</h1>
          <p>{subtitle}</p>
        </div>

        <form className="auth-form" onSubmit={onSubmit}>
          <label>
            Email
            <input
              type="email"
              name="email"
              placeholder="you@example.com"
              value={formState.email}
              onChange={onChange}
              required
            />
          </label>

          <label>
            Password
            <input
              type="password"
              name="password"
              placeholder="Enter your password"
              value={formState.password}
              onChange={onChange}
              required
              minLength={6}
            />
          </label>

          {error ? <p className="message error">{error}</p> : null}
          {success ? <p className="message success">{success}</p> : null}

          <button type="submit" className="primary-button" disabled={busy}>
            {busy ? "Please wait..." : buttonLabel}
          </button>
        </form>

        <p className="auth-footer">
          {footerText} <Link to={footerLinkTo}>{footerLinkLabel}</Link>
        </p>
      </div>
    </div>
  );
}
