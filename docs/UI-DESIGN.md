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
- **Navigation content:** an area the member has No access to is not listed. An area with no page yet is listed as "Em breve" and is not a link. Imóveis is the only business area with pages.
- **Shared components:** page header, summary card, content panel, table, tabs, form field, button, and notice. They use only semantic tokens for color, typography, spacing, borders, radii, focus, and control size, defined once in `apps/web/app/globals.css`.
- **Keyboard and assistive technology:** a skip link moves focus to the content, every control has a visible focus outline and a touch target of at least 44 pixels, the current page is marked for assistive technology, and saving reports success as a status and failure as an alert.

## Implemented identity pages

The pages a visitor uses without a session share one layout: a narrow centered card with the product name, the page title, one form, and text links to the related pages underneath. The owner chose this of four variants on 2026-12-08.

- **Criar conta** (`/register`): email and password. The result is always the same message, whether or not the address already has a user.
- **Confirmar o email** (`/verify-email`): confirms the link from the verification email as soon as it opens and reports success, an invalid or expired link, or a failure that can be retried. An invalid link offers a form to send a new one.
- **Recuperar a palavra-passe** (`/forgot-password`): asks for an address and always shows the same result.
- **Definir nova palavra-passe** (`/reset-password`): sets a new password with the link from the recovery email. An invalid, expired, or missing link leads back to the request page.
- **Iniciar sessão** (`/sign-in`): links to registration and recovery. When the address is not verified it offers to send the verification email again.
- **Definições → Segurança** (`/settings/security`): changes the password of the signed-in user, in its own tab (chosen of four placements on 2026-12-08). It states beforehand that every session ends; afterwards the browser returns to the sign-in page with a confirmation.
- **Passwords:** a new password must have 12 to 128 characters, checked in the page before sending and again by the API. Each new-password field has a "Mostrar" checkbox instead of a second confirmation field.
- **Failures:** validation, rate-limit, and network failures appear as an alert above the form, and what was typed is kept.

## Implemented member pages

Member administration is the Membros tab of Definições (`/settings/members`), built as lists with an editing panel. The owner chose the layout and the location, each of four variants, on 2026-12-08.

- **Owner, members:** each member is listed with email address, role, a one-line access summary such as "Editor: 1 · Leitor: 7 · Sem acesso: 1", and a disclosure with the level in every area. "Alterar acesso" replaces the summary with one row per area and the three levels as radio buttons; "Remover" asks for confirmation first. The owner's own entry has neither action.
- **Owner, invitations:** the form asks for an address and shows the same per-area editor, preset to Leitor everywhere. A notice above it states that the invited person gets Leitor in every area left unchanged, and a line below it repeats the access that will be granted. The form always sends the full access shown. Pending and expired invitations are listed with their access and expiry date, each with "Reenviar" and "Revogar"; revoking asks for confirmation.
- **Member who is not the owner:** the tab explains that only the owner manages members and requests no list. It offers "Sair da conta", which asks for confirmation, then reloads the account list so the account selector and navigation no longer show that account.
- **Aceitar convite** (`/accept-invitation`): accepts the emailed link when it opens. Without a session it asks the person to sign in or register with the invited address and returns to the invitation after sign-in. With a session for another address it says so without showing the invited address and offers to sign out and switch user. On success it selects the new account and links to it.
- **Confirmations** use a modal dialog that Escape and "Cancelar" close; a failure is shown inside the dialog and nothing is removed.
- **Conflicts** (already a member, invitation already pending, the owner cannot change, inviting oneself) and rate limits have their own localized messages.

Ownership transfer and account closure have no pages.

## Implemented property pages

Properties are a table that leads to one page per property. The owner chose this of four variants on 2026-12-08 because it is the simplest for people with little experience of websites: each page does one thing, every step is an ordinary link, and the browser's back button works.

- **Imóveis** (`/properties`, `/properties/archived`): a table with name, locality, type, and the number of rooms to rent, or "Imóvel inteiro" when there are none. Two tabs separate active and archived properties. On a phone the type and room columns are hidden. An Editor sees "Adicionar imóvel".
- **Property page** (`/properties/view?id=`): the property's data, its rooms to rent, and its tenants, each in its own panel, with a link back to the list. Values left blank read "Não indicado".
- **Adicionar imóvel and Alterar imóvel** (`/properties/new`, `/properties/edit?id=`): one form. Optional fields say so in their label. A field with a problem is outlined and explains the problem below it, and an alert above the form says to check the marked fields. The page checks the postal code format, the bedroom count, and the area before sending; the area accepts a comma.
- **Archive and delete:** "Arquivar" and "Eliminar" each ask for confirmation in a dialog that says what happens. An archived property shows a notice, offers only "Restaurar do arquivo", and hides every other change. When the API refuses a deletion or archive, the dialog shows the reason and nothing changes.
- **Rooms:** listed on the property page with "Mudar o nome", "Arquivar" or "Restaurar", and "Eliminar" (with confirmation). A room is added with one field below the list. A name already used in the property is reported next to the form.
- **Tenants:** listed on the property page with their contact details, "Alterar" (`/properties/tenant?id=&property=`, which returns to the property), and "Retirar do imóvel" (with confirmation; the tenant stays in the account). "Adicionar inquilino" offers two choices as radio buttons: pick a tenant the account already has, or create a new one with name, email, phone, and NIF. The page checks the NIF control digit, the email, and the phone before sending.
- **Access:** a Viewer of properties sees the same pages without any button that changes data. A member with No access to tenants sees a notice instead of the tenants panel, and the page does not request the tenants. Only an Editor of tenants can add, change, or remove them.
- **Results** are announced in a status line at the top of the property page.

There is no separate tenants page yet; "Inquilinos" stays "Em breve" in the navigation. Archiving a tenant and restoring deleted records have no pages.

## Implemented themes

All five themes have token values in `apps/web/app/globals.css`. A theme changes colors, radii, and shadows only; the browser tests confirm that the navigation and the position and size of the page regions are identical in every theme.

- **Selector:** Definições → Preferências shows one card per theme with a miniature preview, the name, and a short description. The cards are a radio group, so the arrow keys move between them, and the saved theme carries a "Guardado" label in addition to the selection outline.
- **Preview and save:** choosing a card applies the theme to the page at once without saving. "Guardar" stores it with the other preferences. Leaving the page without saving returns to the saved theme. A failed save shows the error, keeps the chosen card selected for another attempt, and leaves the "Guardado" label on the theme that is really stored.
- **Source of truth:** the saved theme comes from the user's preferences in the database, so it follows the user to other devices and does not change with the selected account.
- **Browser cache:** after the preferences load, the website copies the saved theme name to local storage under `rent-hub.theme`. A small script in the page head applies it before the first paint, which avoids a flash of Ledger while the session loads. The script accepts only the five known names. When the preferences arrive they replace both the page theme and the cached name. Sign-out and an expired session remove the cached name and return the page to Ledger.
- **Contrast:** the browser tests compute the WCAG contrast ratio of the token pairs used for body text, secondary text, links, buttons, navigation, error notices, and disabled text (at least 4.5:1), and for the focus outline and control borders (at least 3:1), in each theme. They check token pairs, not every rendered element; no screen reader or manual review has been done.
