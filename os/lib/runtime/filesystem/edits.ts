import type { files } from "@packages/kernel";

export type StoredChange = Readonly<
  | { type: "write"; path: string; value: Uint8Array }
  | { type: "mkdir"; path: string }
  | { type: "remove"; path: string }
>;

export type Edit =
  | StoredChange
  | Readonly<{ type: "rename"; path: string; to: string } | { type: "restore"; path: string }>;

export function changeOf(change: files.Change): StoredChange {
  switch (change.tag) {
    case "write": {
      return {
        type: "write",
        path: change.val.path,
        value: change.val.value,
      };
    }

    case "mkdir": {
      return {
        type: "mkdir",
        path: change.val,
      };
    }

    case "remove": {
      return {
        type: "remove",
        path: change.val,
      };
    }
  }
}

export function changed(change: StoredChange): files.Change {
  switch (change.type) {
    case "write": {
      return {
        tag: "write",
        val: {
          path: change.path,
          value: change.value,
        },
      };
    }

    case "mkdir": {
      return {
        tag: "mkdir",
        val: change.path,
      };
    }

    case "remove": {
      return {
        tag: "remove",
        val: change.path,
      };
    }
  }
}

export function editOf(edit: files.Edit): Edit {
  if (edit.tag === "modify") {
    return changeOf(edit.val);
  }

  return edit.val.tag === "rename"
    ? {
        type: "rename",
        path: edit.val.val.path,
        to: edit.val.val.to,
      }
    : {
        type: "restore",
        path: edit.val.val,
      };
}

export function edited(edit: Edit): files.Edit {
  if (edit.type === "rename") {
    return {
      tag: "move",
      val: {
        tag: "rename",
        val: {
          path: edit.path,
          to: edit.to,
        },
      },
    };
  }

  if (edit.type === "restore") {
    return {
      tag: "move",
      val: {
        tag: "restore",
        val: edit.path,
      },
    };
  }

  return {
    tag: "modify",
    val: changed(edit),
  };
}
