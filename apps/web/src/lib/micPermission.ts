import {createSignal} from 'solid-js';

type MicAccess = 'unknown' | 'prompt' | 'granted' | 'denied' | 'unsupported';

const [micAccess, setMicAccess] = createSignal<MicAccess>('unknown');
export {micAccess};

let requested = false;

export async function requestMic() {
  if (!navigator.mediaDevices?.getUserMedia) return setMicAccess('unsupported');
  try {
    const stream = await navigator.mediaDevices.getUserMedia({audio: true});
    for (const track of stream.getTracks()) track.stop();
    setMicAccess('granted');
  } catch (e) {
    const denied = e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
    setMicAccess(denied ? 'denied' : 'unsupported');
  }
}

export async function ensureMicAccess() {
  if (requested) return;
  requested = true;
  const status = await navigator.permissions?.query({name: 'microphone' as PermissionName}).catch(() => undefined);
  if (status) {
    status.onchange = () => setMicAccess(status.state);
    if (status.state === 'granted') return setMicAccess('granted');
  }
  await requestMic();
  if (status && micAccess() === 'denied' && status.state === 'prompt') setMicAccess('prompt');
}
