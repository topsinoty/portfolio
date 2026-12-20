const button = document.querySelector('#enter-system');
const supported = window.matchMedia('(min-width: 768px)').matches;

if (button && supported) {
  button.hidden = false;
  button.addEventListener(
    'click',
    async () => {
      if (document.documentElement.requestFullscreen)
        await document.documentElement.requestFullscreen().catch(() => undefined);
      const module = await import('./desktop.js');
      module.boot(document);
    },
    { once: true },
  );
}
