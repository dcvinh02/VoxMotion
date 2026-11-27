// Imported first by index.ts: reports any error thrown while the composition modules load, so
// failures show up in the render log instead of as a silent timeout.
window.addEventListener('error', (event) => {
  console.error(`VoxMotion composition error: ${event.message}`);
});
window.addEventListener('unhandledrejection', (event) => {
  console.error(`VoxMotion composition error: ${String(event.reason)}`);
});
export {};
