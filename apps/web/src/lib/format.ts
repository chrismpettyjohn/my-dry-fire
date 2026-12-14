export const secs = (ms: number | null | undefined) => (ms == null ? '—' : (ms / 1000).toFixed(2));

export const when = (iso: string) => new Date(iso).toLocaleString(undefined, {month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'});

export const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, {month: 'short', day: 'numeric', year: 'numeric'});

export const db = (v: number) => `${Math.round(v)} dB`;
