import {startSignIn} from '../lib/signin';
import {useSearchParams} from '@solidjs/router';
import {AuthCard, Button, createAction} from '@ex-operato/design-kit';

export default function Login() {
  const [params] = useSearchParams<{error?: string}>();
  const {busy, error, run} = createAction();

  return (
    <AuthCard
      logo={<img src="/logo.svg" alt="MyDryFire" />}
      title="MyDryFire"
      lede="Sign in to start a dry fire drill and track your times."
      error={error() || params.error}
    >
      <Button block class="discord" disabled={busy()} onClick={() => void run(startSignIn)}>
        Continue with Discord
      </Button>
    </AuthCard>
  );
}
