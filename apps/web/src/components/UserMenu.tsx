import {Show} from 'solid-js';
import {logout, me} from '../lib/api';
import {Avatar, Menu, MenuHeader, MenuItem, MenuTrigger} from '@ex-operato/design-kit';

export function UserMenu() {
  return (
    <Show when={me()}>
      {u => (
        <Menu
          trigger={t => (
            <MenuTrigger {...t} label={u().username ?? u().displayName} avatar={<Avatar name={u().displayName} src={u().avatarUrl} size={28} />} />
          )}
        >
          <MenuHeader title={u().username ?? u().displayName} detail={u().email} />
          <MenuItem href="/settings">Settings</MenuItem>
          <MenuItem danger onSelect={logout}>
            Log Out
          </MenuItem>
        </Menu>
      )}
    </Show>
  );
}
