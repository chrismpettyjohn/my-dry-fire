export function keepAwake(): () => void {
  let lock: WakeLockSentinel | undefined;
  let released = false;
  void navigator.wakeLock
    ?.request('screen')
    .then(l => (released ? void l.release() : (lock = l)))
    .catch(() => {});
  return () => {
    released = true;
    void lock?.release().catch(() => {});
  };
}
