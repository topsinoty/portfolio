import { serveDomain } from "~/boot/platform/domain";

serveDomain({
  post: (message) => {
    postMessage(message);
  },
  listen: (handler) => {
    addEventListener("message", (event: MessageEvent<unknown>) => {
      handler(event.data);
    });
  },
});
