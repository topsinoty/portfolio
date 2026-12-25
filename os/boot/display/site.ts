import type { PageParts } from "~/boot/display/types";
import { releaseRoot } from "~/lib/runtime/layout";
import { CvWorkspace } from "~/boot/display/workspace";

function linkOf(event: MouseEvent, page: PageParts) {
  const target = event.target;
  const anchor = target instanceof Element ? target.closest("a[href]") : undefined;

  if (!(anchor instanceof HTMLAnchorElement) || anchor.hasAttribute("download")) {
    return undefined;
  }

  if (!page.main.contains(anchor) && !anchor.classList.contains("site-tab")) {
    return undefined;
  }

  return anchor.target === "" || anchor.target === "_self" ? anchor : undefined;
}

export function navigateSite(page: PageParts, release: string, announce: (text: string) => void) {
  const view = new CvWorkspace();
  let isActive = true;
  let request = 0;

  view.content = [...page.main.childNodes];
  page.main.replaceChildren(view);

  async function show(url: URL, shouldRemember: boolean) {
    request += 1;

    const current = request;

    try {
      const path = `${releaseRoot(release)}${url.pathname}`;
      const response = await fetch(path);

      if (!response.ok || !response.headers.get("content-type")?.includes("text/html")) {
        throw new Error("Page unavailable");
      }

      const documentPage = new DOMParser().parseFromString(await response.text(), "text/html");
      const main = documentPage.querySelector("#workspace");

      if (!main) {
        throw new Error("Page unavailable");
      }

      if (!isActive || current !== request) {
        return;
      }

      view.content = [...main.childNodes];
      await view.updateComplete;
      document.title = documentPage.title;
      document.documentElement.dataset["route"] = documentPage.documentElement.dataset["route"];

      if (shouldRemember) {
        history.pushState(undefined, "", url);
      }

      if (url.hash) {
        document.querySelector(`#${CSS.escape(url.hash.slice(1))}`)?.scrollIntoView();
      } else {
        page.main.scrollTo(0, 0);
      }
    } catch {
      if (isActive && current === request) {
        announce("Could not open that page");
      }
    }
  }

  function click(event: MouseEvent) {
    const modifiers = [event.altKey, event.ctrlKey, event.metaKey, event.shiftKey];

    if (event.defaultPrevented || event.button !== 0 || modifiers.includes(true)) {
      return;
    }

    const anchor = linkOf(event, page);

    if (!anchor) {
      return;
    }

    const url = new URL(anchor.href);

    if (url.origin !== location.origin) {
      return;
    }

    if (url.pathname === location.pathname && url.search === location.search) {
      return;
    }

    event.preventDefault();
    void show(url, true);
  }

  const back = () => {
    void show(new URL(location.href), false);
  };

  document.addEventListener("click", click);
  addEventListener("popstate", back);

  return () => {
    isActive = false;
    page.main.replaceChildren(...view.content);
    document.removeEventListener("click", click);
    removeEventListener("popstate", back);
  };
}
