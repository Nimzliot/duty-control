import { useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";

export function AuthPage() {
  const { session, signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [formState, setFormState] = useState({ email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (session) {
    return <Navigate to="/dashboard" replace />;
  }

  function handleChange(event) {
    const { name, value } = event.target;
    setFormState((current) => ({ ...current, [name]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");

    const { error: authError } = await signIn(formState);

    if (authError) {
      setError(authError.message);
      setBusy(false);
      return;
    }

    navigate(location.state?.from?.pathname || "/dashboard", { replace: true });
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-8">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(0,0,0,0.07),transparent_22%),linear-gradient(180deg,rgba(0,0,0,0.03),transparent_280px)] dark:bg-[radial-gradient(circle_at_top_left,rgba(255,255,255,0.1),transparent_22%),linear-gradient(180deg,rgba(255,255,255,0.03),transparent_280px)]" />

      <div className="relative grid w-full max-w-6xl gap-6 lg:grid-cols-[1.15fr_0.85fr]">
        <section className="panel flex flex-col justify-between p-8 sm:p-10">
          <div>
            <p className="metric-label">AI-Based Duty Cycle Control</p>
            <h1 className="mt-4 text-4xl font-semibold tracking-tight sm:text-6xl">
              Professional monitoring for your boost converter.
            </h1>
            <p className="mt-6 max-w-2xl text-base text-zinc-600 dark:text-zinc-300">
              The authentication flow stays simple: users are created in Supabase, and this app
              only signs them into the control dashboard. Once inside, the UI focuses on live
              voltage, duty-cycle decisions, PWM output, and system stability.
            </p>
          </div>

          <div className="mt-10 grid gap-4 sm:grid-cols-3">
            {[
              ["Linear Regression", "Backend predicts the optimal PWM duty cycle."],
              ["Closed Loop", "ESP32 samples voltage and reapplies PWM every 2 seconds."],
              ["Multi-Page UI", "Dashboard, analytics, device control, history, and settings."],
            ].map(([title, description]) => (
              <div key={title} className="panel-muted p-4">
                <p className="text-sm font-semibold">{title}</p>
                <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">{description}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="panel p-8 sm:p-10">
          <p className="metric-label">Supabase Login</p>
          <h2 className="mt-4 text-3xl font-semibold tracking-tight">Sign in</h2>
          <p className="mt-3 text-sm text-zinc-500 dark:text-zinc-400">
            Use the email and password of a user already created in Supabase Auth.
          </p>

          <form className="mt-8 grid gap-5" onSubmit={handleSubmit}>
            <label className="grid gap-2">
              <span className="text-sm font-medium">Email</span>
              <input
                type="email"
                name="email"
                placeholder="you@example.com"
                value={formState.email}
                onChange={handleChange}
                required
                className="rounded-2xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-zinc-950 outline-none ring-0 transition focus:border-zinc-950 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-50 dark:focus:border-zinc-50"
              />
            </label>

            <label className="grid gap-2">
              <span className="text-sm font-medium">Password</span>
              <input
                type="password"
                name="password"
                placeholder="Enter your password"
                value={formState.password}
                onChange={handleChange}
                required
                minLength={6}
                className="rounded-2xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-zinc-950 outline-none ring-0 transition focus:border-zinc-950 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-50 dark:focus:border-zinc-50"
              />
            </label>

            {error ? (
              <div className="rounded-2xl border border-zinc-300 bg-zinc-100 px-4 py-3 text-sm text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
                {error}
              </div>
            ) : null}

            <button
              type="submit"
              disabled={busy}
              className="rounded-2xl bg-zinc-950 px-4 py-3 text-sm font-semibold text-zinc-50 transition hover:bg-zinc-800 disabled:cursor-progress disabled:opacity-70 dark:bg-zinc-50 dark:text-zinc-950 dark:hover:bg-zinc-200"
            >
              {busy ? "Signing in..." : "Sign in"}
            </button>
          </form>

          <div className="mt-8 rounded-2xl border border-zinc-200 p-4 text-sm text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
            User accounts are managed in Supabase. This app does not create signup accounts.
          </div>
        </section>
      </div>
    </div>
  );
}
