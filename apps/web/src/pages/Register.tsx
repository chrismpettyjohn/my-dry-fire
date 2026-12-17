import {PASSWORD_MIN} from '@dryfire/shared';
import {register, useAuth} from '../lib/client';
import {Link, Redirect, useLocation} from 'wouter';
import {AuthForm, field} from '../components/AuthForm';
import {Field, useAction} from '@ex-operato/design-kit';

export default function Register() {
  const [, nav] = useLocation();
  const signedIn = useAuth(s => !!s.token);
  const {busy, error, run} = useAction();
  if (signedIn && !busy) return <Redirect to="/" replace />;

  const submit = (data: FormData) =>
    run(async () => {
      await register({email: field(data, 'email').trim(), displayName: field(data, 'name').trim(), password: field(data, 'password')});
      nav('/', {replace: true});
    });

  return (
    <AuthForm
      title="Create Account"
      error={error}
      busy={busy}
      submit="Create Account"
      onSubmit={submit}
      secondary={
        <Link href="/login" className="dk-btn secondary block">
          Sign In
        </Link>
      }
    >
      <Field label="First name" name="name" autoComplete="given-name" maxLength={80} required autoFocus />
      <Field label="Email" name="email" type="email" autoComplete="username" required />
      <Field
        label={`Password (at least ${PASSWORD_MIN} characters)`}
        name="password"
        type="password"
        autoComplete="new-password"
        minLength={PASSWORD_MIN}
        required
      />
    </AuthForm>
  );
}
