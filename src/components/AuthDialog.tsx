import { Link } from 'react-router-dom';
import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Mail, X } from 'lucide-react';
import { useAuth } from '@/lib/auth';

export function AuthDialog({ open, onClose, reason }: { open: boolean; onClose: () => void; reason?: string }) {
  const { signInWithEmail, verifyCode, email: signedInEmail } = useAuth();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'sent'>('email');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { if (open) { setStep('email'); setError(null); setCode(''); } }, [open]);
  useEffect(() => { if (signedInEmail && open) onClose(); }, [signedInEmail, open, onClose]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  async function sendLink(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try { await signInWithEmail(email.trim()); setStep('sent'); }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }
  async function submitCode(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try { await verifyCode(email.trim(), code); }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[70] grid place-items-center bg-black/80 px-4 backdrop-blur-sm"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
          <motion.div role="dialog" aria-modal="true" aria-labelledby="auth-title"
            initial={{ y: 16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 8, opacity: 0 }}
            className="relative w-full max-w-md border border-white/15 bg-ink-900 p-7 shadow-2xl">
            <button type="button" aria-label="Close" onClick={onClose} className="absolute right-3 top-3 p-2 text-bone-dim hover:text-white"><X size={18} /></button>
            <p className="label text-blood-bright">Optional sign-in</p>
            <h2 id="auth-title" className="display mt-2 text-4xl">One email.<br />No password.</h2>
            <p className="mt-3 text-sm text-bone-dim">{reason ?? 'You don’t need an account to vote. Sign in with your email only if you want an account tied to your address.'}</p>

            {step === 'email' ? (
              <form onSubmit={sendLink} className="mt-6 space-y-3">
                <label htmlFor="auth-email" className="label">Email address</label>
                <input id="auth-email" autoFocus type="email" required autoComplete="email" inputMode="email"
                  placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} className="field" />
                <button type="submit" disabled={busy} className="btn-red w-full disabled:opacity-60"><Mail size={18} />{busy ? 'Sending…' : 'Email me a sign-in link'}</button>
              </form>
            ) : (
              <div className="mt-6 space-y-5">
                <p role="status" className="border-l-2 border-blood pl-3 text-sm">
                  Check <strong className="text-white">{email}</strong>. Open the link on this device, or type the 6-digit code from the email below.
                </p>
                <p className="text-xs leading-relaxed text-bone-mute" data-testid="spam-hint">
                  Nothing after a minute or two? Check your spam or promotions folder; the email comes from “LP Showdown”. Still nothing? Go back and try again, or use a different address.
                </p>
                <form onSubmit={submitCode} className="space-y-3">
                  <label htmlFor="auth-code" className="label">Sign-in code</label>
                  <input id="auth-code" autoFocus inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,8}" maxLength={8}
                    placeholder="123456" value={code} onChange={(e) => setCode(e.target.value)} className="field font-mono tracking-[0.4em]" />
                  <button type="submit" disabled={busy || code.length < 6} className="btn-ghost w-full disabled:opacity-50">{busy ? 'Checking…' : 'Verify code'}</button>
                </form>
                <button type="button" onClick={() => setStep('email')} className="label hover:text-white">Use a different email</button>
              </div>
            )}
            {error && <p role="alert" className="mt-4 text-sm text-blood-bright">{error}</p>}
            <p className="mt-5 text-xs leading-relaxed text-bone-mute">By continuing you agree to the <Link to="/terms" onClick={onClose} className="underline hover:text-white">Terms</Link> and accept the <Link to="/privacy" onClick={onClose} className="underline hover:text-white">Privacy notice</Link>. We use your email only to sign you in and keep one vote per person.</p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
