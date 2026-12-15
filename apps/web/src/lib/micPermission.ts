import {create} from 'zustand';

type MicAccess = 'unknown' | 'prompt' | 'granted' | 'denied' | 'unsupported';

export const useMicAccess = create<{access: MicAccess}>(() => ({access: 'unknown'}));
const set = (access: MicAccess) => useMicAccess.setState({access});

let requested = false;

export async function requestMic() {
  if (!navigator.mediaDevices?.getUserMedia) return set('unsupported');
  try {
    const stream = await navigator.mediaDevices.getUserMedia({audio: true});
    for (const track of stream.getTracks()) track.stop();
    set('granted');
  } catch (e) {
    const denied = e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
    set(denied ? 'denied' : 'unsupported');
  }
}

export async function ensureMicAccess() {
  if (requested) return;
  requested = true;
  const status = await navigator.permissions?.query({name: 'microphone' as PermissionName}).catch(() => undefined);
  if (status) {
    status.onchange = () => set(status.state);
    if (status.state === 'granted') return set('granted');
  }
  await requestMic();
  if (status && useMicAccess.getState().access === 'denied' && status.state === 'prompt') set('prompt');
}
