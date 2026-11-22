import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { auth, createCompany, extractProfileAtSignup, register, ApiError, rateLimitDetailOf } from '@/lib/api';
import { redirectToApp, safeReturnPath, shouldStayInCentriton } from '@/lib/appRouting';
import type { StepOneState, StepTwoState } from '@/types/register';
import { StepIndicator } from '@/components/registration/StepIndicator';
import { StepOneForm } from '@/components/registration/StepOneForm';
import { StepTwoForm } from '@/components/registration/StepTwoForm';

const LogoMark = () => (
  <svg viewBox="0 0 16 16" fill="none" width="17" height="17">
    <rect x="1" y="1" width="6" height="6" rx="1.2" fill="white" />
    <rect x="9" y="1" width="6" height="6" rx="1.2" fill="white" opacity=".4" />
    <rect x="1" y="9" width="6" height="6" rx="1.2" fill="white" opacity=".4" />
    <rect x="9" y="9" width="6" height="6" rx="1.2" fill="white" />
  </svg>
);

const MicrosoftLogo = () => (
  <svg width="13" height="13" viewBox="0 0 13 13" fill="none">
    <rect x=".5" y=".5" width="5.5" height="5.5" fill="#F25022" />
    <rect x="7" y=".5" width="5.5" height="5.5" fill="#7FBA00" />
    <rect x=".5" y="7" width="5.5" height="5.5" fill="#00A4EF" />
    <rect x="7" y="7" width="5.5" height="5.5" fill="#FFB900" />
  </svg>
);

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useAuth();
  // Same green banner serves several arrivals: straight from signup pending
  // verification, back from a completed verification, and back from a
  // completed password reset (which ends with "now sign in").
  const arrivedFrom = location.state as {
    registered?: boolean;
    verified?: boolean;
    passwordReset?: boolean;
    email?: string;
    from?: string;            // the page a logged-out visitor asked for (ProtectedRoute)
  } | null;
  const [email, setEmail] = useState(arrivedFrom?.email ?? '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // Set only when login fails because the email isn't verified yet — offers
  // a way back to the code screen instead of a dead-end error.
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(
    arrivedFrom?.verified
      ? 'Email verified. Please sign in.'
      : arrivedFrom?.registered
        ? 'Account created successfully. Please sign in.'
        : arrivedFrom?.passwordReset
          ? 'Password updated. Please sign in with your new password.'
          : null,
  );

  const handleLogin = async () => {
    if (submitting) return;
    setError(null);
    setUnverifiedEmail(null);
    setSubmitting(true);
    try {
      const loggedIn = await login(email, password);
      // Users created via /companies/{id}/team are flagged with
      // must_change_password — divert them to the rotation screen before
      // they can hit the dashboard. ProtectedRoute would catch this on its
      // own, but explicit navigation avoids the visible bounce.
      if (loggedIn.must_change_password) {
        navigate('/change-password', { replace: true });
      } else if (
        !shouldStayInCentriton(loggedIn) &&
        redirectToApp(loggedIn.default_app!)
      ) {
        // This user's default app is the other workspace (spark_studio), not
        // Centriyon. redirectToApp() navigates away; stop here.
        return;
      } else {
        navigate(safeReturnPath(arrivedFrom?.from));
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        // Backend's message already explains this is an unverified email.
        setError(err.message || 'Please verify your email before logging in.');
        setUnverifiedEmail(email.trim());
      } else {
        setError('Invalid email or password');
      }
    } finally {
      setSubmitting(false);
    }
  };

  // Original code may well have expired by the time someone hits this —
  // fire a resend on the way to the code screen so there's always a fresh
  // one waiting, rather than making them ask for it themselves.
  const goVerifyEmail = () => {
    const target = unverifiedEmail;
    if (!target) return;
    setUnverifiedEmail(null);
    navigate('/verify-email', { state: { email: target } });
    void auth.resendVerification(target).catch(() => {});
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') void handleLogin();
  };

  return (
    <div className="auth">
      <div className="auth-card">
        <div className="auth-l">
          <div>
            <div className="flex items-center gap-[10px] mb-3">
              <div className="w-9 h-9 bg-[#4040C8] rounded-[10px] flex items-center justify-center flex-shrink-0">
                <LogoMark />
              </div>
              <span className="text-[17px] font-extrabold text-white tracking-tight">Centriyon</span>
            </div>
            <p style={{ fontSize: '11px', color: 'rgba(255,255,255,.4)', lineHeight: 1.65, marginTop: '10px', marginBottom: '32px', maxWidth: '250px' }}>
              Your AI workspace for regulated corporate reporting. Centriyon turns source documents into
              board- and investor-ready reports — with traceable figures, linked drivers, and CMA / Tadawul-aligned
              disclosures.
            </p>
          </div>
          <div className="flex flex-col gap-[10px]">
            <div className="auth-stat"><div className="auth-sv">ESG Disclosure Report</div><div className="auth-sl">CMA / Tadawul-aligned ESG disclosures</div></div>
            <div className="auth-stat"><div className="auth-sv">Quarterly Report</div><div className="auth-sl">Document-first quarterly results</div></div>
            <div className="auth-stat"><div className="auth-sv">Annual Report</div><div className="auth-sl">Full-year report, end-to-end</div></div>
          </div>
        </div>
        <div className="auth-r">
          <h2>Welcome back</h2>
          <p>Sign in to your Centriyon account</p>
          {banner && (
            <div style={{ fontSize: '11px', color: '#30A46C', marginBottom: '10px' }} role="status">
              {banner}
            </div>
          )}
          <div className="fl">
            <label>Email address</label>
            <input
              type="email"
              className="inp"
              placeholder="ahmad@al-noor.sa"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (banner) setBanner(null);
              }}
            />
          </div>
          <div className="fl">
            <label>Password</label>
            <div style={{ position: 'relative' }}>
              <input
                type={showPassword ? 'text' : 'password'}
                className="inp"
                placeholder="••••••••"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (banner) setBanner(null);
                }}
                onKeyDown={handleKeyDown}
                style={{ paddingRight: 36 }}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                title={showPassword ? 'Hide password' : 'Show password'}
                style={{
                  position: 'absolute',
                  top: '50%',
                  right: 10,
                  transform: 'translateY(-50%)',
                  width: 22,
                  height: 22,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'transparent',
                  border: 0,
                  padding: 0,
                  cursor: 'pointer',
                  color: '#8A90A8',
                }}
              >
                {showPassword ? (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-7 0-11-8-11-8a18.5 18.5 0 0 1 5.06-5.94" />
                    <path d="M9.9 4.24A10.94 10.94 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                    <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
                    <line x1="1" y1="1" x2="23" y2="23" />
                  </svg>
                ) : (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                )}
              </button>
            </div>
          </div>
          <div className="flex justify-between text-[11px] mb-[14px]">
            <label className="flex items-center gap-[6px] text-[#5A6080] cursor-pointer">
              <input type="checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} style={{ accentColor: '#4040C8' }} /> Remember me
            </label>
            <a className="text-[#4040C8] cursor-pointer" onClick={() => navigate('/forgot-password')}>Forgot password?</a>
          </div>
          <button className="btn-auth" onClick={handleLogin} disabled={submitting}>
            {submitting ? 'Signing in…' : 'Sign in to Portal'}
          </button>
          {error && (
            <div style={{ fontSize: '11px', color: '#E5484D', marginTop: '8px' }} role="alert">
              {error}
              {unverifiedEmail && (
                <>
                  {' '}
                  <a className="text-[#4040C8] cursor-pointer" onClick={goVerifyEmail}>
                    Verify your email
                  </a>
                </>
              )}
            </div>
          )}
          {/* <div className="auth-div">or</div>
          <button className="btn-sso"><MicrosoftLogo /> Continue with Microsoft SSO</button> */}
          <div className="auth-sw">No account? <a onClick={() => navigate('/register')}>Create one</a></div>
        </div>
      </div>
    </div>
  );
}

export function SignupPage() {
  const navigate = useNavigate();

  const [step, setStep] = useState<1 | 2>(1);
  const [stepOne, setStepOne] = useState<StepOneState>({
    full_name: '',
    email: '',
    password: '',
    confirmPassword: '',
  });
  const [stepTwo, setStepTwo] = useState<StepTwoState>({
    companyName: '',
    jurisdiction: 'KSA',
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleStepOneSubmit = (data: StepOneState) => {
    setError('');

    if (
      !data.full_name.trim() ||
      !data.email.trim() ||
      !data.password ||
      !data.confirmPassword
    ) {
      setError('All fields are required');
      return;
    }
    if (!data.email.includes('@')) {
      setError('Please enter a valid email address');
      return;
    }
    if (data.password.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }
    if (data.password !== data.confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    setStepOne(data);
    setStep(2);
  };

  const handleStepTwoSubmit = async (data: StepTwoState) => {
    if (loading) return;
    setError('');

    if (!data.companyName.trim()) {
      setError('Company name is required');
      return;
    }

    setStepTwo(data);
    setLoading(true);
    try {
      const companyRes = await createCompany({
        name: data.companyName,
        jurisdiction: data.jurisdiction || undefined,
      });
      const companyId = companyRes.company.id;

      // Kick off background profile extraction from the doc / website (best-effort
      // — never block account creation on it).
      try {
        await extractProfileAtSignup(companyId, data.file ?? null, data.website);
      } catch {
        /* extraction is best-effort; onboarding falls back to manual */
      }

      const res = await register({
        email: stepOne.email,
        password: stepOne.password,
        full_name: stepOne.full_name,
        company_id: companyId,
      });

      // The backend says so when no code is needed (on-premises installs have no email server):
      // the account is already active, so show sign-in instead of a code box nobody can fill.
      if (res.verification_required === false) {
        navigate('/login', { state: { registered: true, email: stepOne.email } });
        return;
      }

      navigate('/verify-email', {
        state: { email: stepOne.email, emailSent: res.email_sent, emailMessage: res.email_message },
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        // Email already registered — resubmitting the same unverified email
        // is fine (backend silently reissues the code), so send them to the
        // code screen instead of a dead-end error.
        navigate('/verify-email', { state: { email: stepOne.email } });
        return;
      }
      const rateLimit = rateLimitDetailOf(err);
      if (rateLimit) {
        // A code was already sent moments ago (e.g. a double-submit) — the
        // account exists either way, so this isn't a failure, just a reason
        // to go straight to the code screen instead of asking again.
        navigate('/verify-email', {
          state: { email: stepOne.email, notice: rateLimit.message, retryAfterSeconds: rateLimit.retryAfterSeconds },
        });
        return;
      }
      if (err instanceof ApiError && err.status === 403) {
        // Defensive only — unreachable via this flow since companyId always
        // comes from a company we just created, so it never has members yet.
        setError(err.message || 'This company already has members. Ask an admin for an invite.');
      } else {
        setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleBack = () => {
    setError('');
    setStep(1);
  };

  return (
    <div className="auth">
      <div className="auth-card">
        <div className="auth-l">
          <div>
            <div className="flex items-center gap-[10px] mb-3">
              <div className="w-9 h-9 bg-[#4040C8] rounded-[10px] flex items-center justify-center flex-shrink-0">
                <LogoMark />
              </div>
              <span className="text-[17px] font-extrabold text-white tracking-tight">Centriyon</span>
            </div>
            <p style={{ fontSize: '11px', color: 'rgba(255,255,255,.4)', lineHeight: 1.65, marginBottom: '32px', maxWidth: '240px' }}>
              Turn your source documents into board- and investor-ready reports — GRI 2021,
              IFRS S1/S2, SAMA &amp; CMA pre-configured.
            </p>
          </div>
          <div className="flex flex-col gap-[10px]">
            <div className="auth-stat"><div className="auth-sv">One setup, always ready</div><div className="auth-sl">GRI 2021, SAMA &amp; CMA pre-configured</div></div>
            <div className="auth-stat"><div className="auth-sv">AI per department</div><div className="auth-sl">Each dept gets its own trained agent</div></div>
          </div>
        </div>
        <div className="auth-r">
          <StepIndicator currentStep={step} />
          <h2>{step === 1 ? 'Your Details' : 'Company Setup'}</h2>
          <p>
            {step === 1
              ? 'Step 1 of 2 — Personal information'
              : 'Step 2 of 2 — Your organisation'}
          </p>

          {step === 1 ? (
            <StepOneForm
              initialValues={stepOne}
              onSubmit={handleStepOneSubmit}
              error={error}
            />
          ) : (
            <StepTwoForm
              initialValues={stepTwo}
              onSubmit={handleStepTwoSubmit}
              onBack={handleBack}
              error={error}
              loading={loading}
            />
          )}
        </div>
      </div>
    </div>
  );
}
