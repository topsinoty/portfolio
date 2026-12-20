# Topsinoty interface

The CV supports a reader scanning projects on a phone, a recruiter printing a résumé and a curious visitor opening the browser desktop. Keep the text readable at every width and let each reader choose their next step.

## Visual language

The computer, terminal, printed page, headphones and type on the bar borrow from a small personal workstation. The smile on the screen doubles as the site mark. Use the same silhouette and ink outline at every size. Keep pixels in illustrations and controls. Set long text in a proportional face.

The shared tokens are defined in `os/srv/site/assets/wm/page.css`. Use `--paper` for the workspace, `--panel` for raised surfaces, `--edge` for frames and `--rule` between sections. Violet marks actions and focus uses a contrasting orange. The desktop uses the same theme as the page. Only controls that move on press and floating windows have an offset shadow.

Use Bricolage Grotesque for headings, DM Sans for text and IBM Plex Mono for commands, paths and measured values. The Latin WOFF2 files come from Fontsource versions 5.3.2, 5.3.1 and 5.3.2 respectively. Each includes its original license.

## Interaction

The bottom bar stays in view. The document above it owns its scroll position. The desktop mounts over that document after a click. Standard controls have a 44 px minimum target. Use an actual dialog for choices that block other work and preserve the reader’s place when it closes. Keep window focus, selected workspace, saving and publication visually distinct.

## Review

The first review found touching letters at large sizes and too much space before the projects. The revised spacing preserves the illustration while revealing the beginning of the work list. The site tab’s accessible name includes the visible domain. The print view removes the interactive controls and moves contact details under the name. The browser suite captures light, dark and project views under `build/reports` for comparison.
