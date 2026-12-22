import type { SystemEntry } from "~/srv/site/types";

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

declare const bootIntegrity: string;

function isEntry(value: unknown): value is SystemEntry {
  return (
    typeof value === "object" &&
    value !== null &&
    "boot" in value &&
    typeof value.boot === "function"
  );
}

async function firmware(release: string): Promise<SystemEntry> {
  const script = document.createElement("script");
  const { promise, resolve, reject } = Promise.withResolvers<undefined>();

  script.src = `/releases/${encodeURIComponent(release)}/boot.js`;
  script.integrity = bootIntegrity;
  script.type = "module";

  script.addEventListener(
    "load",
    () => {
      resolve(undefined);
    },
    { once: true },
  );

  script.addEventListener(
    "error",
    () => {
      reject(new Error("Boot integrity check failed"));
    },
    { once: true },
  );

  document.head.append(script);

  try {
    await promise;
    const module: unknown = await import(script.src);

    if (!isEntry(module)) {
      throw new Error("The system entry is missing.");
    }

    return module;
  } finally {
    script.remove();
  }
}

async function fullscreen(shouldEnter: boolean): Promise<void> {
  try {
    if (shouldEnter) {
      await root.requestFullscreen();
    } else if (document.fullscreenElement) {
      await document.exitFullscreen();
    } else {
      return;
    }
  } catch {
    return;
  }
}

const clientMode = "system";

async function start(button: HTMLButtonElement, release: string): Promise<void> {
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
    const module = await firmware(release);

    await request;

    preference(clientMode, "on", sessionStorage);

    await module.boot({
      release,
      status,
      button,
      left() {
        preference(clientMode, "", sessionStorage);
      },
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

const release = root.dataset["release"];

const canStart = isSecureContext && "Worker" in globalThis && "MessageChannel" in globalThis;

if (canStart && release && entry instanceof HTMLButtonElement) {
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
    void start(entry, release);
  };

  entry.addEventListener("click", enter);

  if (preference(clientMode, undefined, sessionStorage) === "on") {
    enter();
  }
}

export {};
