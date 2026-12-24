export async function loadStyles() {
  const page = document.querySelector<HTMLLinkElement>('link[href*="wm/page.css"]');
  const link = document.createElement("link");
  const { promise, resolve, reject } = Promise.withResolvers<undefined>();

  link.rel = "stylesheet";
  link.href = new URL("display.css", page?.href ?? location.href).href;

  link.addEventListener("load", () => {
    resolve(undefined);
  });

  link.addEventListener("error", () => {
    reject(new Error("The display styles could not load"));
  });

  document.head.append(link);
  await promise;

  return link;
}

export function pageParts() {
  const main = document.querySelector("#workspace");
  const bar = document.querySelector("#bar");
  const tasks = document.querySelector("#tasks");

  if (!(
    main instanceof HTMLElement &&
    bar instanceof HTMLElement &&
    tasks instanceof HTMLElement
  )) {
    throw new TypeError("This page has no workspace to attach to");
  }

  return {
    main,
    bar,
    tasks,
  };
}
