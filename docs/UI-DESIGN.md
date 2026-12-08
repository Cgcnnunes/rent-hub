# UI Design Direction

## Status and visual reference

The [refined UI concept](ui-concept.html) is a self-contained, illustrative HTML file. Download it and open it locally in a browser to explore the five themes, simulated device sizes, and example areas. It uses fictional data; business actions are disabled. It is not the application, a complete interaction specification, or evidence that accessibility or functionality has been implemented.

The concept also retains a comparison mode for earlier layout directions. Those alternatives are historical exploration, not additional selected application layouts. Where the concept and product requirements differ, [Product Requirements](PRODUCT.md) and the associated feature decisions take precedence.

## Selected shared structure

Use the Atlantic structure across desktop, tablet, and mobile: a consistent information architecture, navigation, account context, page headings, actions, summary cards, and related content panels. Adapt navigation and layout to available screen space without changing functionality or authorization between devices or themes.

Use shared, accessible components and semantic tokens for color, typography, spacing, borders, radii, focus, and component states. Verify contrast, keyboard use, focus visibility, disabled states, and non-color status cues for all themes as the application is built; the static concept does not replace those checks.

## Themes and preference

All five themes use the same structure and features. Their colors and shapes are visual directions, not fixed production values:

- **Ledger (default):** cool neutrals, navy accents, understated borders, and restrained radii.
- **Atlantic:** deep teal navigation, light surfaces, and soft teal accents.
- **Bento:** cool blue and violet accents with rounded surfaces.
- **Casa:** warm cream and coral colors with friendly rounded surfaces.
- **Dark:** charcoal and navy surfaces with teal accents and legible light text.

Persist a user's choice across sessions, devices, and account switches as specified in [Product Requirements](PRODUCT.md#selected-ui-direction-and-themes); the database is authoritative and saving failures must be visible.

## Illustrative workflows

The concept sketches the agreed direction for rooms and signers, contract conflicts and renewals, payment allocations and partial periods, deposits, maintenance costs, document upload availability, permission-aware notifications, predictions, reports, member access, and recovery. Each feature issue and the product requirements still define the actual rules and unresolved interactions. Unavailable capabilities may be shown as disabled with a clear explanation; do not imply that they already work.

## Implemented shell

The website implements the shared structure for the signed-in pages. It is tested in Chromium at desktop, tablet, and phone sizes.

- **Desktop, 1024 pixels and wider:** labelled side navigation, a top bar with the account selector, the user's email address and sign-out, and the page content.
- **Tablet, 640 to 1023 pixels:** the side navigation becomes an icon rail. Each item keeps its name for assistive technology and as a tooltip.
- **Phone, below 640 pixels:** a bottom bar holds Painel, Imóveis, Contratos, Pagamentos, and "Mais", which opens a sheet with the remaining areas.
- **Navigation content:** an area the member has No access to is not listed. An area with no page yet is listed as "Em breve" and is not a link.
- **Shared components:** page header, summary card, content panel, table, tabs, form field, button, and notice. They use only semantic tokens for color, typography, spacing, borders, radii, focus, and control size, defined once in `apps/web/app/globals.css`.
- **Keyboard and assistive technology:** a skip link moves focus to the content, every control has a visible focus outline and a touch target of at least 44 pixels, the current page is marked for assistive technology, and saving reports success as a status and failure as an alert.

Only the Ledger theme has values. The page already carries the user's saved theme name, so the other four themes need token values and a selector, not structural changes. Contrast has been chosen to meet WCAG AA for Ledger but has not been measured by a tool.
