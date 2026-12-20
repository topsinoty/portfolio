export function boot(document) {
  const bar = document.querySelector('.system-bar');
  const windowElement = document.createElement('section');
  windowElement.setAttribute('aria-label', 'Browser desktop');
  windowElement.className = 'desktop-window';
  windowElement.innerHTML =
    '<strong>topsinoty desktop</strong><p>System booted from the published release.</p><button id="return-cv" type="button">Return to CV</button>';
  document.body.append(windowElement);
  bar?.querySelector('#return-cv')?.addEventListener('click', () => windowElement.remove());
}
