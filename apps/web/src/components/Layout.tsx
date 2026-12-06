import {UserMenu} from './UserMenu';
import {me, token} from '../lib/api';
import {reconnectDiscord} from '../lib/signin';
import {createEffect, Show, type JSX} from 'solid-js';
import {A, Navigate, type RouteSectionProps} from '@solidjs/router';
import {ensureMicAccess, micAccess, requestMic} from '../lib/micPermission';
import {Alert, Brand, Button, Container, Navbar} from '@ex-operato/design-kit';

export function Layout(props: RouteSectionProps) {
  createEffect(() => {
    if (me()?.discordAppInstalled === false) reconnectDiscord();
  });
  createEffect(() => {
    if (token()) void ensureMicAccess();
  });
  return (
    <Show when={token()} fallback={<Navigate href="/login" />}>
      <Navbar
        tone="tinted"
        tint="#ff6b1a"
        brand={
          <>
            <Brand href="/" mark={<img src="/logo.svg" alt="" />} name="MyDryFire" />
            <nav class="nav-links">
              <A href="/" end>
                Train
              </A>
              <A href="/history">History</A>
            </nav>
          </>
        }
      >
        <UserMenu />
      </Navbar>
      <Container>
        <MicBanner />
        {props.children as JSX.Element}
      </Container>
    </Show>
  );
}

function MicBanner() {
  return (
    <Show when={micAccess() === 'prompt' || micAccess() === 'denied' || micAccess() === 'unsupported'}>
      <Alert tone="warn" class="mic-banner">
        <Show
          when={micAccess() === 'prompt'}
          fallback={
            micAccess() === 'denied'
              ? 'MyDryFire needs the microphone to hear your shots. Allow it in your browser’s site settings, then reload the page.'
              : 'This browser can’t use the microphone. Open MyDryFire over HTTPS in a current browser.'
          }
        >
          <span>MyDryFire needs the microphone to hear your shots.</span>
          <Button size="sm" onClick={() => void requestMic()}>
            Allow Microphone
          </Button>
        </Show>
      </Alert>
    </Show>
  );
}
