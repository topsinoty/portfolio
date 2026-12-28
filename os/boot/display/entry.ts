import * as z from "zod/mini";

const root = document.documentElement;
const theme = document.querySelector("#theme");
const clock = document.querySelector("#clock");
const entry = document.querySelector("#enter-system");

function preference(key: string, value?: string, storage = localStorage): string | undefined {
  try {
    if (value !== undefined) {
      storage.setItem(key, value);
    }

    return storage.getItem(key) ?? undefined;
  } catch {
    return undefined;
  }
}

function setTheme(isDark: boolean): void {
  root.dataset["theme"] = isDark ? "dark" : "light";
  theme?.setAttribute("aria-label", isDark ? "Switch to light theme" : "Switch to dark theme");
}

if (theme instanceof HTMLButtonElement) {
  const saved = preference("theme");

  setTheme(saved ? saved === "dark" : matchMedia("(prefers-color-scheme: dark)").matches);
  theme.hidden = false;

  theme.addEventListener("click", () => {
    setTheme(root.dataset["theme"] !== "dark");
    preference("theme", root.dataset["theme"]);
  });
}

if (clock instanceof HTMLTimeElement) {
  const format = new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });

  const tick = () => {
    const date = new Date();

    clock.textContent = format.format(date);
    clock.dateTime = date.toISOString();
    clock.hidden = false;
  };

  tick();
  setInterval(tick, 10_000);
}

const audience = preference("profile");

const remembered = [...document.querySelectorAll<HTMLAnchorElement>("a[data-profile]")].filter(
  (anchor) => audience === anchor.dataset["profile"] && !anchor.hasAttribute("aria-current"),
);

for (const anchor of remembered) {
  anchor.dataset["remembered"] = "true";
  anchor.title = "Your previous choice";
}

document.addEventListener("click", (event) => {
  const target = event.target;
  const anchor = target instanceof Element ? target.closest("a[data-profile]") : undefined;

  if (anchor instanceof HTMLAnchorElement) {
    preference("profile", anchor.dataset["profile"]);
  }

  if (!(target instanceof Element) || !target.closest("[data-print]")) {
    return;
  }

  event.preventDefault();
  print();
});

const desktop = z.object({
  enter: z.custom<(left: () => void) => Promise<void>>((value) => typeof value === "function"),
});

async function fullscreen(shouldEnter: boolean): Promise<void> {
  try {
    if (shouldEnter) {
      await root.requestFullscreen();
    } else if (document.fullscreenElement) {
      await document.exitFullscreen();
    }
  } catch {
    return;
  }
}

const clientMode = "system";

async function start(button: HTMLButtonElement): Promise<void> {
  const request = fullscreen(true);

  button.disabled = true;
  button.setAttribute("aria-busy", "true");
  const status = document.createElement("section");

  status.id = "boot";
  status.setAttribute("role", "status");
  status.setAttribute("aria-label", "Starting the system");
  const heading = document.createElement("h2");

  heading.textContent = "Starting the system";
  status.append(heading);
  document.body.append(status);

  try {
    const module: unknown = await import(new URL("system/desktop.js", import.meta.url).href);

    await request;

    preference(clientMode, "on", sessionStorage);

    await desktop.parse(module).enter(() => {
      preference(clientMode, "", sessionStorage);
      void fullscreen(false);
      button.focus();
    });

    status.remove();
  } catch {
    await request;
    await fullscreen(false);
    const info = document.createElement("p");

    info.textContent = "The system could not start. Your page is still available.";
    const retry = document.createElement("button");

    retry.textContent = "Retry";
    const dismiss = document.createElement("button");

    dismiss.textContent = "Dismiss";

    dismiss.addEventListener("click", () => {
      status.remove();
      button.focus();
    });

    retry.addEventListener("click", () => {
      status.remove();
      button.click();
    });

    status.append(info, retry, dismiss);
    retry.focus();
  } finally {
    button.disabled = false;
    button.removeAttribute("aria-busy");
  }
}

const canStart = isSecureContext && "Worker" in globalThis && "Suspending" in WebAssembly;

if (canStart && entry instanceof HTMLButtonElement) {
  const size = matchMedia("(min-width: 760px)");

  const update = () => {
    entry.hidden = !size.matches;
  };

  update();
  size.addEventListener("change", update);

  const enter = () => {
    if (!size.matches || entry.disabled) {
      return;
    }

    document.querySelector("#boot")?.remove();
    void start(entry);
  };

  entry.addEventListener("click", enter);

  if (preference(clientMode, undefined, sessionStorage) === "on") {
    enter();
  }
}
