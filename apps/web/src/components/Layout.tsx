import {UserMenu} from './UserMenu';
import {me, token} from '../lib/api';
import {reconnectDiscord} from '../lib/signin';
import {createEffect, Show, type JSX} from 'solid-js';
import {Brand, Container, Navbar} from '@ex-operato/design-kit';
import {A, Navigate, type RouteSectionProps} from '@solidjs/router';

export function Layout(props: RouteSectionProps) {
  createEffect(() => {
    if (me()?.discordAppInstalled === false) reconnectDiscord();
  });
  return (
    <Show when={token()} fallback={<Navigate href="/login" />}>
      <Navbar
        tone="tinted"
        tint="#ff6b1a"
        brand={
          <>
            <Brand href="/" mark={<img src="/logo.svg" alt="" />} name="DryFire" />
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
      <Container>{props.children as JSX.Element}</Container>
    </Show>
  );
}
