---
type: concept
---

# Design

The CV serves three readers: someone scanning projects on a phone, a recruiter printing the résumé, and a visitor
opening the desktop. Text stays readable at every width, and each reader chooses their own next step.

## Visual language

The computer, terminal, printed page, headphones and type on the bar come from a small personal workstation. The smile
on the screen is also the site mark, drawn with the same silhouette and ink outline at every size. Illustrations and
controls are pixel art; long text is set in a proportional face.

The design tokens for colour, type, spacing, shadow and motion are in `os/srv/site/assets/wm/page.css`, and styles use
them rather than literal values. Violet marks actions, and focus uses a contrasting orange. The desktop shares the page's theme. Only
controls that move when pressed and floating windows have an offset shadow.

Headings are set in Bricolage Grotesque, body text in DM Sans, and commands, paths and measured values in IBM Plex
Mono. The Latin WOFF2 files and their licences are in `os/srv/site/assets/fonts/`.

## Interaction

The bottom bar stays in view, and the document above it keeps its own scroll position. The desktop mounts over that
document only after a click. Standard controls have a minimum target of 44 px. A choice that blocks other work opens
in a real dialog, which returns the reader to the same place when it closes. Window focus, the selected workspace,
saving and publishing each look different.

## See also

- [Services](spec/SERVICES.md)
- [Deployment and claims](spec/DEPLOYMENT.md)
- [Foundation](foundation.md)
