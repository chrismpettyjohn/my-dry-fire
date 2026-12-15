import {useEffect, useRef} from 'react';
import {finishSignIn} from '../lib/client';
import {useLocation, useSearchParams} from 'wouter';

export default function AuthCallback() {
  const [, nav] = useLocation();
  const [params] = useSearchParams();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      try {
        await finishSignIn(params);
        nav('/', {replace: true});
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Discord sign-in failed.';
        nav(`/login?error=${encodeURIComponent(msg)}`, {replace: true});
      }
    })();
  }, [nav, params]);

  return (
    <div className="dk-auth">
      <div className="dk-auth-card">
        <p>Signing you in…</p>
      </div>
    </div>
  );
}
