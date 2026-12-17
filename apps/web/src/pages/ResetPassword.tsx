import {resetPassword} from '../lib/client';
import {PASSWORD_MIN} from '@dryfire/shared';
import {AuthForm, field} from '../components/AuthForm';
import {Link, useLocation, useSearchParams} from 'wouter';
import {AuthCard, Field, useAction} from '@ex-operato/design-kit';

export default function ResetPassword() {
  const [, nav] = useLocation();
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const {busy, error, run} = useAction();

  const submit = (data: FormData) =>
    run(async () => {
      const password = field(data, 'password');
      if (password !== field(data, 'confirm')) throw new Error('The passwords don’t match.');
      await resetPassword(token, password);
      nav('/', {replace: true});
    });

  if (!token)
    return (
      <AuthCard logo={<img src="/logo.svg" alt="MyDryFire" />} title="Link Not Valid" lede="This link is missing its code. Ask for a new one.">
        <div className="auth-links">
          <Link href="/forgot-password">Send a new link</Link>
        </div>
      </AuthCard>
    );

  return (
    <AuthForm title="Choose a Password" error={error} busy={busy} submit="Set Password" onSubmit={submit}>
      <Field
        label={`New password (at least ${PASSWORD_MIN} characters)`}
        name="password"
        type="password"
        autoComplete="new-password"
        minLength={PASSWORD_MIN}
        required
      />
      <Field label="Confirm password" name="confirm" type="password" autoComplete="new-password" minLength={PASSWORD_MIN} required />
    </AuthForm>
  );
}
