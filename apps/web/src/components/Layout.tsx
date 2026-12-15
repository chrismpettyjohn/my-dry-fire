import {UserMenu} from './UserMenu';
import {Link, Redirect} from 'wouter';
import {useAuth} from '../lib/client';
import {useEffect, type ReactNode} from 'react';
import {ensureMicAccess, requestMic, useMicAccess} from '../lib/micPermission';
import {Alert, Brand, Button, Container, Navbar} from '@ex-operato/design-kit';

export function Layout(props: {children: ReactNode}) {
  const token = useAuth(s => s.token);
  useEffect(() => {
    if (token) void ensureMicAccess();
  }, [token]);
  if (!token) return <Redirect to="/login" />;
  return (
    <>
      <Navbar
        tone="tinted"
        tint="#ff6b1a"
        brand={
          <>
            <Brand href="/" mark={<img src="/logo.svg" alt="" />} name="MyDryFire" />
            <nav className="nav-links">
              <Link href="/">Train</Link>
              <Link href="/history">History</Link>
            </nav>
          </>
        }
      >
        <UserMenu />
      </Navbar>
      <Container>
        <MicBanner />
        {props.children}
      </Container>
    </>
  );
}

function MicBanner() {
  const access = useMicAccess(s => s.access);
  if (access !== 'prompt' && access !== 'denied' && access !== 'unsupported') return null;
  return (
    <Alert tone="warn" className="mic-banner">
      {access === 'prompt' ? (
        <>
          <span>MyDryFire needs the microphone to hear your shots.</span>
          <Button size="sm" onClick={() => void requestMic()}>
            Allow Microphone
          </Button>
        </>
      ) : access === 'denied' ? (
        'MyDryFire needs the microphone to hear your shots. Allow it in your browser’s site settings, then reload the page.'
      ) : (
        'This browser can’t use the microphone. Open MyDryFire over HTTPS in a current browser.'
      )}
    </Alert>
  );
}
