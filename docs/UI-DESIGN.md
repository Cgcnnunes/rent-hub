# UI Design Direction

## Status and visual reference

The [refined UI concept](ui-concept.html) is a self-contained, illustrative HTML file. Download it
and open it locally in a browser to explore the five themes, simulated device sizes, and example
areas. It uses fictional data; business actions are disabled. It is not the application, a complete
interaction specification, or evidence that accessibility or functionality has been implemented.

The concept also retains a comparison mode for earlier layout directions. Those alternatives are
historical exploration, not additional selected application layouts. Where the concept and product
requirements differ, [Product Requirements](PRODUCT.md) and the associated feature decisions take
precedence.

## Selected shared structure

Use the Atlantic structure across desktop, tablet, and mobile: a consistent information
architecture, navigation, account context, page headings, actions, summary cards, and related
content panels. Adapt navigation and layout to available screen space without changing functionality
or authorization between devices or themes.

Use shared, accessible components and semantic tokens for color, typography, spacing, borders,
radii, focus, and component states. Verify contrast, keyboard use, focus visibility, disabled
states, and non-color status cues for all themes as the application is built; the static concept
does not replace those checks.

## Themes and preference

All five themes use the same structure and features. Their colors and shapes are visual directions,
not fixed production values:

- **Ledger (default):** cool neutrals, navy accents, understated borders, and restrained radii.
- **Atlantic:** deep teal navigation, light surfaces, and soft teal accents.
- **Bento:** cool blue and violet accents with rounded surfaces.
- **Casa:** warm cream and coral colors with friendly rounded surfaces.
- **Dark:** charcoal and navy surfaces with teal accents and legible light text.

Persist a user's choice across sessions, devices, and account switches as specified in
[Product Requirements](PRODUCT.md#selected-ui-direction-and-themes); the database is authoritative
and saving failures must be visible.

## Illustrative workflows

The concept sketches the agreed direction for rooms and signers, contract conflicts and renewals,
payment allocations and partial periods, deposits, maintenance costs, document upload availability,
permission-aware notifications, predictions, reports, member access, and recovery. Each feature
issue and the product requirements still define the actual rules and unresolved interactions.
Unavailable capabilities may be shown as disabled with a clear explanation; do not imply that they
already work.

## Implemented shell

The website implements the shared structure for the signed-in pages. It is tested in Chromium at
desktop, tablet, and phone sizes.

- **Desktop, 1024 pixels and wider:** labelled side navigation, a top bar with the account selector,
  the user's email address and sign-out, and the page content.
- **Tablet, 640 to 1023 pixels:** the side navigation becomes an icon rail. Each item keeps its name
  for assistive technology and as a tooltip.
- **Phone, below 640 pixels:** a bottom bar holds Painel, Imóveis, Contratos, Pagamentos, and
  "Mais", which opens a sheet with the remaining areas.
- **Navigation content:** an area the member has No access to is not listed. An area with no page
  yet is listed as "Em breve" and is not a link. Imóveis, Contratos, Pagamentos, Despesas, and
  Documentos are the business areas with pages.
- **Shared components:** page header, summary card, content panel, table, tabs, form field, button,
  and notice. They use only semantic tokens for color, typography, spacing, borders, radii, focus,
  and control size, defined once in `apps/web/app/globals.css`.
- **Keyboard and assistive technology:** a skip link moves focus to the content, every control has a
  visible focus outline and a touch target of at least 44 pixels, the current page is marked for
  assistive technology, and saving reports success as a status and failure as an alert.

## Implemented identity pages

The pages a visitor uses without a session share one layout: a narrow centered card with the product
name, the page title, one form, and text links to the related pages underneath. The owner chose this
of four variants on 2026-12-08.

- **Criar conta** (`/register`): email and password. The result is always the same message, whether
  or not the address already has a user.
- **Confirmar o email** (`/verify-email`): confirms the link from the verification email as soon as
  it opens and reports success, an invalid or expired link, or a failure that can be retried. An
  invalid link offers a form to send a new one.
- **Recuperar a palavra-passe** (`/forgot-password`): asks for an address and always shows the same
  result.
- **Definir nova palavra-passe** (`/reset-password`): sets a new password with the link from the
  recovery email. An invalid, expired, or missing link leads back to the request page.
- **Iniciar sessão** (`/sign-in`): links to registration and recovery. When the address is not
  verified it offers to send the verification email again.
- **Definições → Segurança** (`/settings/security`): changes the password of the signed-in user, in
  its own tab (chosen of four placements on 2026-12-08). It states beforehand that every session
  ends; afterwards the browser returns to the sign-in page with a confirmation.
- **Passwords:** a new password must have 12 to 128 characters, checked in the page before sending
  and again by the API. Each new-password field has a "Mostrar" checkbox instead of a second
  confirmation field.
- **Failures:** validation, rate-limit, and network failures appear as an alert above the form, and
  what was typed is kept.

## Implemented member pages

Member administration is the Membros tab of Definições (`/settings/members`), built as lists with an
editing panel. The owner chose the layout and the location, each of four variants, on 2026-12-08.

- **Owner, members:** each member is listed with email address, role, a one-line access summary such
  as "Editor: 1 · Leitor: 7 · Sem acesso: 1", and a disclosure with the level in every area.
  "Alterar acesso" replaces the summary with one row per area and the three levels as radio buttons;
  "Remover" asks for confirmation first. The owner's own entry has neither action.
- **Owner, invitations:** the form asks for an address and shows the same per-area editor, preset to
  Leitor everywhere. A notice above it states that the invited person gets Leitor in every area left
  unchanged, and a line below it repeats the access that will be granted. The form always sends the
  full access shown. Pending and expired invitations are listed with their access and expiry date,
  each with "Reenviar" and "Revogar"; revoking asks for confirmation.
- **Member who is not the owner:** the tab explains that only the owner manages members and requests
  no list. It offers "Sair da conta", which asks for confirmation, then reloads the account list so
  the account selector and navigation no longer show that account.
- **Aceitar convite** (`/accept-invitation`): accepts the emailed link when it opens. Without a
  session it asks the person to sign in or register with the invited address and returns to the
  invitation after sign-in. With a session for another address it says so without showing the
  invited address and offers to sign out and switch user. On success it selects the new account and
  links to it.
- **Confirmations** use a modal dialog that Escape and "Cancelar" close; a failure is shown inside
  the dialog and nothing is removed.
- **Conflicts** (already a member, invitation already pending, the owner cannot change, inviting
  oneself) and rate limits have their own localized messages.

Ownership transfer and account closure have no pages.

## Implemented property pages

Properties are a table that leads to one page per property. The owner chose this of four variants on
2026-12-08 because it is the simplest for people with little experience of websites: each page does
one thing, every step is an ordinary link, and the browser's back button works.

- **Imóveis** (`/properties`, `/properties/archived`): a table with name, locality, type, and the
  number of rooms to rent, or "Imóvel inteiro" when there are none. Two tabs separate active and
  archived properties. On a phone the type and room columns are hidden. An Editor sees "Adicionar
  imóvel".
- **Property page** (`/properties/view?id=`): the property's data, its rooms to rent, and its
  tenants, each in its own panel, with a link back to the list. Values left blank read "Não
  indicado".
- **Adicionar imóvel and Alterar imóvel** (`/properties/new`, `/properties/edit?id=`): one form.
  Optional fields say so in their label. A field with a problem is outlined and explains the problem
  below it, and an alert above the form says to check the marked fields. The page checks the postal
  code format, the bedroom count, and the area before sending; the area accepts a comma.
- **Archive and delete:** "Arquivar" and "Eliminar" each ask for confirmation in a dialog that says
  what happens. An archived property shows a notice, offers only "Restaurar do arquivo", and hides
  every other change. When the API refuses a deletion or archive, the dialog shows the reason and
  nothing changes.
- **Rooms:** listed on the property page with "Mudar o nome", "Arquivar" or "Restaurar", and
  "Eliminar" (with confirmation). A room is added with one field below the list. A name already used
  in the property is reported next to the form.
- **Tenants:** listed on the property page with their contact details, "Alterar"
  (`/properties/tenant?id=&property=`, which returns to the property), and "Retirar do imóvel" (with
  confirmation; the tenant stays in the account). "Adicionar inquilino" offers two choices as radio
  buttons: pick a tenant the account already has, or create a new one with name, email, phone, and
  NIF. The page checks the NIF control digit, the email, and the phone before sending.
- **Access:** a Viewer of properties sees the same pages without any button that changes data. A
  member with No access to tenants sees a notice instead of the tenants panel, and the page does not
  request the tenants. Only an Editor of tenants can add, change, or remove them.
- **Results** are announced in a status line at the top of the property page.

There is no separate tenants page yet; "Inquilinos" stays "Em breve" in the navigation. Archiving a
tenant has no page. Deleted records are recovered on the
[deleted-items page](#implemented-deleted-items-page).

## Implemented contract pages

Contracts are a list, a set of questions asked one per page to create or change a contract, and one
page per contract that starts with what to do next. The owner chose this of four variants on
2026-12-08 as the easiest for older people and people with little experience of websites.

- **Contratos** (`/contracts`, `/contracts/past`): a table with the property and room, the signers,
  the dates, and the state. "Em curso" lists drafts, signed contracts, and any contract with a
  renewal to decide, which is marked "Renovação por decidir". "Terminados" lists ended, ended early,
  and cancelled contracts. On a phone the signers and dates are hidden. An Editor sees "Novo
  contrato".
- **Novo contrato** (`/contracts/new`): six questions, each on its own step with "Passo n de 6": the
  space (property, then the whole property or one room), the dates, the signers, the rent and
  deposit, the other occupants, and the renewal. "Continuar" checks only the current step, "Voltar
  atrás" keeps the answers, and moving to a step puts the focus on its question. Rent, deposit,
  occupants, and renewal can be left blank. The last step saves a draft; nothing is signed there.
- **Dates already taken:** the dates step lists the periods that signed contracts already hold on
  the chosen space, counting a renewal still to decide, and says that the draft can be saved but not
  signed for those dates. The API still decides at signing.
- **Signers:** tenants of the account are ticked from a list. An Editor of tenants can add a new
  tenant inside the step; the tenant is linked to the chosen property and ticked.
- **Contract page** (`/contracts/view?id=`): a highlighted "A seguir" box says what the contract is
  waiting for: review and sign a draft, decide a renewal, or nothing, with the relevant dates. Below
  it are the contract's data, the confirmed renewals, and "Outras ações".
- **Signing:** "Assinar contrato" is in the box of a draft. When another signed contract holds the
  space, the page says so and lists the occupied dates.
- **Renewal:** "Confirmar renovação" shows the proposed period and asks whether to propose the same
  renewal afterwards or to stop renewing, with an optional notice deadline for the new period.
  "Registar não renovação" asks for the date the notice was sent and the last day of the contract.
- **Other actions:** only the ones the contract's state allows are shown: record or remove an early
  end, remove a non-renewal, undo the last renewal, return to draft to correct, cancel before the
  start date, and delete a draft or a cancelled contract. Cancelling and deleting ask for
  confirmation.
- **Alterar contrato** (`/contracts/edit?id=`): a draft goes through the same six questions with its
  answers filled in. A signed contract offers only the occupants and renewal steps and says how to
  correct the rest.
- **Access:** a Viewer of contracts sees the list and the contract page without any button that
  changes data. Creating or changing a contract also needs access to Imóveis and Inquilinos; without
  it the page explains why. A property, room, or signer the member may not read is shown as "Nome
  reservado".
- **Dates and amounts:** dates use the browser's date field and are shown in the user's date format;
  amounts are typed in euros with an optional comma. "Today" for these pages is the calendar day in
  Portugal, as in the API.

The property page does not list its contracts yet, and notice reminders have no pages. The letter of
a non-renewal is described with the [document pages](#implemented-document-pages).

## Implemented rent pages

Pagamentos is a list of the signed contracts and one page per contract that starts with what to do
next. Recording money and creating rents ask one question per step. The owner chose this of four
variants on 2026-12-08, again as the easiest for older people and people with little experience of
websites.

- **Pagamentos** (`/payments`): a box says whether any rent is late and how much in total. Below it
  a table lists each contract with its property and room, its signers, the amount late, and the
  amount still to receive, with late contracts first. On a phone the signers and the amount to
  receive are hidden.
- **Rent page of a contract** (`/payments/view?id=`): an "A seguir" box names the most pressing
  thing: no rents yet, a late rent with the amount missing and since when, the next rent and its due
  date, or everything paid. Money received and not yet given to a rent is mentioned there. The box
  holds the main button, "Registar um recebimento", or the two ways of creating rents when there are
  none.
- **Rents:** unpaid rents come first, oldest at the top, then paid ones. A whole calendar month is
  named ("Novembro de 2026"); any other period shows its two dates. Each line is one sentence, and
  "Ver" opens the amount, due date, period, receipts, and discounts of that rent, with "Alterar
  renda", "Registar um desconto", and "Apagar renda".
- **Recording a receipt:** three steps. How much, when, and optionally how; which rents it pays,
  with the oldest unpaid rent suggested first and every amount editable, and what is left over shown
  as it changes; and a summary to confirm. Nothing is saved before the last step. The request
  carries a request key, so pressing twice or trying again records one receipt.
- **Correcting a receipt:** the same steps with the answers filled in. The rents it already pays are
  kept as they are for the landlord to adjust; when they add up to more than the corrected amount
  the step refuses to continue. "Retirar das rendas" removes its allocations after a confirmation,
  and only a receipt that pays no rent offers "Apagar recebimento".
- **Creating the rents in one go:** three steps: the amount and how often, the due day (or weekday,
  and the due month for periods longer than a month) with the choice of also creating rents when a
  renewal is confirmed, and the list of rents that will be created. That list marks partial periods,
  offers a separately agreed amount for a partial first or last period, and lists the periods left
  as they are with the reason. Nothing is created before "Criar as rendas".
- **One rent by hand:** a form with the period, the due date, the amount, and a note. A period that
  already has a rent, or whose rent was deleted, is refused with the reason.
- **Discounts:** a discount needs an amount no greater than what the rent still owes and an
  explanation. The page says that the original rent stays and that a discount is not money received.
- **Deposit:** the panel shows the agreed deposit, what was recorded as received, returned, and
  deducted, and the tracked balance, and says that the app holds no money and does not judge a
  deduction. A deduction needs an explanation. A record, or the deletion of one, that would leave
  the balance below zero is refused first; the page then shows the current and the resulting balance
  and asks to confirm, and sends that resulting balance with the confirmation. A different balance
  in the meantime asks again.
- **Rent changes:** "Propor nova renda" stores a proposal and says that no rent changed. "Ver o que
  muda e aplicar" lists the rents that would change, with old and new amounts, and the rents left
  alone because they have receipts or discounts or a different amount. Applying sends exactly the
  listed rents; when they changed in the meantime the list is loaded again. An applied change cannot
  be undone and a proposal can be cancelled.
- **Periods with a deleted rent:** shown only when there are any. A rent that can still be recovered
  blocks its period; a period whose rent was purged offers "Voltar a permitir o período" after
  explaining that the deleted rent does not come back.
- **History:** "Ver o histórico de alterações" loads the recorded additions, changes, and removals
  with their amounts.
- **Access:** a Viewer of payments sees everything without any button that changes data. A contract
  that is not signed has no rent page.

A deleted rent or receipt is recovered on the [deleted-items page](#implemented-deleted-items-page).
There is no page yet for changing a discount, a deposit record, or a proposal in place (they are
removed or cancelled and added again), the 90-day forecast, and the reports.

## Implemented document pages

Documentos is one list of every saved document, grouped by the record it belongs to, and saving a
document asks one question per step. Four variants were drawn (a table, step by step, folders, and
documents only on each record's page); the step-by-step one was built under the owner's standing
preference for the layout that is easiest for older people and people with little experience of
websites. For long lists, for the wait while a file is checked, and for the letters of a contract,
four more variants were drawn on 2026-12-14 (one thing at a time, folders, a search, and numbered
pages); the owner chose one thing at a time.

- **Documentos** (`/documents`): a box asks "Tem um papel para guardar?" and holds the main button.
  Below it the saved documents are listed under the name of their property, tenant, contract,
  expense, or maintenance record, each with its type, size, and the date it was saved. A document
  whose record is archived, deleted, or outside the member's access is listed under "Registo
  arquivado ou indisponível". The newest 25 documents are shown first; "Mostrar mais documentos"
  adds 25 more, and a line says "A mostrar 25 de 63 documentos." A member who cannot see every kind
  of record reads only how many are shown, because the total counts all documents of the account.
  The last line says how much space the account's documents use.
- **Saving a document** (`/documents/new`): three steps: which file; what it belongs to (a property,
  a tenant, a contract, an expense, or a maintenance record, then which one); and the name it is
  saved under, with the chosen file and record repeated. The file's type and size are checked before
  continuing, and nothing is sent before the last step. Meanwhile the page says "Estamos a verificar
  se o ficheiro é seguro. Pode demorar até meio minuto. Não feche esta página.", because the first
  check after a quiet time took up to 19 seconds on TEST.
- **Refused files:** a file that fails the security check, a check that could not be done, a file
  that is not what its type says, and a file that is too large each get their own sentence, and the
  answers stay so the person can try again.
- **When uploads are not available:** the box and the first step are replaced by "Ainda não é
  possível guardar documentos", which also says that saved documents stay available. This is the
  state of an environment without a malware scanner; TEST and PROD each have one.
- **Downloading:** "Descarregar" saves the file to the device under the document's name, with the
  extension of its type added when the name lacks it. Documents never open inside the website.
- **Changing a document** (`/documents/edit?id=`): one form with the name and the record it belongs
  to; the file itself cannot be replaced. "Apagar documento" asks for confirmation and says that the
  document can be recovered for 30 days.
- **On a record's page:** the property page, the contract page, the page that changes an expense,
  and the page of a maintenance record have a "Documentos" panel that lists that record's documents
  and offers "Guardar um documento aqui", which opens the steps with the record already chosen.
- **Letters of a contract:** right after a non-renewal is recorded, the box at the top of the
  contract page asks "Quer guardar a carta que enviou?", with "Guardar a carta" and "Agora não". The
  rent page asks the same after a new rent is proposed with the day the tenant was told. Afterwards
  the saved letter, or the button that saves it, is in that box and beside that rent change. Saving
  asks one question, "Que ficheiro é a carta?", because the contract and the name ("Carta de não
  renovação" or "Carta da nova renda") are known; the name can be changed later in Documentos. A
  member who cannot save documents sees saved letters without the question or the button.
- **Access:** a Viewer of documents sees and downloads them without any button that saves or
  changes. A member with No access does not see the area or the panels. The records offered in the
  second step are those the member can see.

A deleted document is recovered on the [deleted-items page](#implemented-deleted-items-page). The
tenant has no page of its own, so a tenant's documents appear only in Documentos.

## Implemented expense pages

Despesas is one list of the expenses of a period, grouped by month, and recording an expense asks
one question per step. Four variants were drawn (a table with filters, step by step with sentences,
by property, and by type of expense); the step-by-step one was built under the owner's standing
preference for the layout that is easiest for older people and people with little experience of
websites.

- **Despesas** (`/expenses`): a box asks "Teve uma despesa com um imóvel?" and holds the main
  button. A panel "O que quer ver?" has three choices, each with its name above it: the period (the
  current year at first, the four years before it, or "Desde sempre"), the property, and the type of
  expense. Changing a choice loads the list again.
- **Totals:** one sentence says how many expenses match and what they add up to, followed by the
  amount of each type that has any. They come from the API and cover every expense that matches the
  choices. The amounts by type are left out when one type is chosen.
- **The list:** expenses are grouped under the month of their expense date, newest first, with the
  month's amount next to its name. Each expense is named by its type and amount, followed by a
  sentence with the property, the date, and the description. An Editor sees "Alterar" on each.
- **Recording an expense** (`/expenses/new`): three steps: which property (only active ones, because
  an archived property accepts no new expense); which of the six types; and the amount, the expense
  date (today at first), and an optional description, with the chosen property and type repeated.
  Nothing is sent before the last step. The request carries a request key, so pressing twice or
  trying again records one expense.
- **After recording:** the page names the expense and offers "Guardar a fatura ou o recibo", which
  opens the document steps with that expense already chosen.
- **Changing an expense** (`/expenses/edit?id=`): one form with the type, the amount, the date, and
  the description, under the name of the property. The page says that an expense does not move to
  another property. Below it are the expense's documents and "Apagar despesa", which asks for
  confirmation and says that the expense can be recovered for 30 days. An expense with documents is
  not deleted, and the dialog says why.
- **Amounts and dates:** an amount is typed in euros with an optional comma and may not exceed
  1,000,000 €. The date is the one the landlord gives; the page calls it "Data da despesa" and says
  that the totals use it.
- **On the property page:** a "Despesas" panel lists every expense of that property with the
  sentence of totals, and offers "Registar uma despesa aqui", which opens the steps with the
  property already chosen. An archived property keeps the list and loses the button.
- **In Documentos:** an expense's documents are listed under its type, amount, and date, and "A uma
  despesa" is one of the records a document can be given to.
- **Access:** a Viewer of expenses sees everything without any button that records or changes.
  Recording also needs access to Imóveis, because the property is chosen from a list; without it the
  page explains why. A member without access to Imóveis sees "Nome reservado" instead of property
  names and no property choice.

A deleted expense is recovered on the [deleted-items page](#implemented-deleted-items-page). The
lists are not paged, the period choice offers whole years only, and the expense report belongs to
its own feature. An expense is linked to a piece of work on the
[maintenance pages](#implemented-maintenance-pages).

## Implemented maintenance pages

Manutenção lists the work that still needs attention first, and each piece of work has a page that
offers its next step as a button. Four variants were drawn (a table with filters, step by step with
sentences, a board by status, and by property); the step-by-step one was built under the owner's
standing preference for the layout that is easiest for older people and people with little
experience of websites. The pages call a maintenance record "trabalho".

- **Manutenção** (`/maintenance`): a box asks "Há alguma coisa para arranjar?" and holds the main
  button. A panel "O que quer ver?" has two choices, the property and the status. Changing a choice
  loads the list again.
- **The list:** "Por tratar" holds the work that is Por fazer or Em curso, under a sentence that
  says how many there are; "Já fechados" holds the completed and the cancelled. Each piece of work
  is named by its title, followed by a sentence with the property, the status, and the date that
  matters for it: when it was reported and is planned for, or when it was completed and what it
  cost. "Abrir" opens its page.
- **Recording** (`/maintenance/new`): three steps: which property (only active ones); what has to be
  done, in a few words, with an optional description; and the reported date (today at first), an
  optional planned date, and an optional estimate, with the chosen property and title repeated. A
  planned date before the reported date is refused before sending. Nothing is sent before the last
  step, and new work is always Por fazer.
- **The page of a piece of work** (`/maintenance/view?id=`): its title, property, status sentence,
  and description. For an Editor a box asks "O que quer fazer a seguir?" with one button for each
  allowed change: "Começar o trabalho", "Marcar como concluído", "Voltar a por fazer", "Cancelar o
  trabalho", or, once closed, only "Reabrir o trabalho". Completing first asks "Em que dia ficou
  concluído?" (today at first, never before the reported date); the other changes apply at once and
  can be undone by reopening. A sentence confirms each change.
- **Custos:** the estimate comes first, in its own sentence. Below it a sentence says what the
  linked expenses add up to, followed by each expense with "Desligar". "Despesa já registada" lists
  the other expenses of the same property and "Juntar esta despesa" links the chosen one; "Registar
  uma despesa nova" opens the expense steps with the property chosen. The page says so when an
  expense already belongs to other work.
- **Changing** (`/maintenance/edit?id=`): one form with the title, the description, the dates, and
  the estimate, under the name of the property, plus the completion date while the work is
  completed. The page says that work does not move to another property. "Apagar trabalho" asks for
  confirmation, says that it can be recovered for 30 days and that the linked expenses stay, and is
  refused while the work has documents.
- **On the property page:** a "Manutenção" panel lists every piece of work of that property and
  offers "Registar um trabalho aqui". An archived property keeps the list and loses the button.
- **In Documentos:** a document of a piece of work is listed under its title and reported date, and
  "A uma manutenção" is one of the records a document can be given to.
- **Access:** a Viewer of maintenance sees everything without any button that records or changes.
  Recording also needs access to Imóveis. Linking and unlinking need Editor access to Manutenção and
  at least Viewer access to Despesas; a member without access to Despesas is told that the actual
  costs are not shown. A member without access to Imóveis sees "Nome reservado" instead of property
  names.

Deleted work is recovered on the [deleted-items page](#implemented-deleted-items-page). The list is
not paged, the steps always record open work (work that is already done is recorded and then
completed), and maintenance does not appear in the dashboard or the reports yet.

## Implemented notification and calendar pages

Notificações shows the alerts of the current member with the most urgent one first, and Calendário
shows the dates of one month at a time. Four variants were drawn (step by step with sentences, a
table with a month grid, one agenda for alerts and dates, and summary cards with a bell); the
step-by-step one was built under the owner's standing preference for the layout that is easiest for
older people and people with little experience of websites. The pages call an alert "aviso".

- **Notificações** (`/notifications`): a sentence says how many alerts are unread. A box "O que
  fazer a seguir" holds the most urgent unread alert in a whole sentence, its dates and amount, a
  button to where it is dealt with ("Ver os pagamentos" or "Abrir o contrato"), and "Já tratei,
  marcar como visto". Overdue rent comes first, oldest due date first, then renewal reminders,
  nearest deadline first.
- **The lists:** "Por ver" holds the other unread alerts and "Já vistos" the read ones, each with
  its link and a button that marks it as seen or as not seen again. A renewal reminder counts the
  days left to the deadline the landlord entered ("Faltam 6 dias para o prazo de renovação do
  contrato de …", "Hoje é o último dia …"). An alert that no longer applies when it is marked is
  explained, and the list loads again. "Ver o calendário" opens the calendar.
- **Calendário** (`/calendar`): the month's name, "Mês anterior" and "Mês seguinte", and one panel
  per day that has events, with today marked "Hoje". Each event is a sentence (rent due with what is
  still owed or that it is paid, a reminder, the notice deadline, a contract start or end, planned
  maintenance) with the place and an "Abrir" button to its contract, rent, or maintenance page. A
  month without events says so.
- **Preferences:** Definições → Preferências has two boxes under "Avisos", one for overdue rent and
  one for renewal deadlines, saved with the other preferences.
- **Access:** Notificações appears in the navigation only with access to that area, and Calendário
  only with access to Contratos, Pagamentos, or Manutenção. A member without access to Imóveis sees
  "Nome reservado" instead of property names.

The reminder days of a contract (60, 30, and 7 by default) cannot be changed on the website yet, the
unread count is not shown in the navigation or the dashboard, and the calendar has no grid view.

## Implemented dashboard page

Painel (`/dashboard`) is the first page after sign-in. Four variants were drawn (step by step with
sentences, summary cards, one agenda ordered by date, and compact tables); the step-by-step one was
built under the owner's standing preference for the layout that is easiest for older people and
people with little experience of websites.

- **Top:** the selected account's name and a sentence with today's date in words ("Hoje é
  terça-feira, 8 de dezembro de 2026. Isto é o que precisa de saber.").
- **O que fazer primeiro:** a box with each overdue rent ("A renda de … está em atraso. Ainda faltam
  …") with "Ver os pagamentos", and each property with an undecided renewal ending within 90 days
  with "Ver os contratos". With nothing urgent, a sentence says so.
- **Rendas dos próximos 90 dias:** first a note that it is a prediction that creates nothing, then
  one sentence with the total, the part already recorded and the part estimated, and a table by
  month that says whether each month is recorded, estimated, or both. A warning follows when deleted
  rent leaves the forecast incomplete, and a line per contract without a rent schedule, with "Criar
  o calendário".
- **Os seus imóveis hoje:** one line per property: "arrendado por inteiro", "2 de 3 quartos
  arrendados", or "livre", with a "Renovação por decidir" label.
- **Próximas datas** (30 days, without rent due), **Trabalhos por fazer** (open work with its status
  and planned date, and an "Abrir" button), and **O que foi feito por último** (the latest five
  activity sentences and "Ver toda a atividade").
- **As suas permissões:** the member's access per area stays at the bottom.
- **Access:** a section the member cannot read is left out without a notice. A failed load offers
  "Tentar novamente".

The dashboard cannot yet be filtered by property, and it does not show the unread alert count.

## Implemented report and activity pages

Relatórios shows the figures of one calendar year, and Atividade lists what was done in the account.
Four variants were drawn (step by step with sentences, tabs with full tables and filters, bar
charts, and summary cards with detail tables); the step-by-step one was built under the owner's
standing preference for the layout that is easiest for older people and people with little
experience of websites.

- **Relatórios** (`/reports`): "De que ano quer ver?" offers this year and the two before it as
  large buttons, this year chosen first. The page then shows, in this order, each report the member
  may read.
- **Precisa de atenção:** a box with the rent overdue today, whatever the year chosen ("Hoje há … de
  renda em atraso."), one line per overdue rent, and one line per missing period ("Falta registar a
  renda de … de 01/03/2026 a 31/03/2026. Os valores abaixo não a incluem."), each with "Ver os
  pagamentos". With nothing to show, a sentence says everything is up to date.
- **Rendas de …:** a sentence with the rent due after the agreed discounts and the money received,
  then a table of the twelve months with "A receber" and "Recebido" and a total row, and a note that
  "A receber" is the agreed rent less discounts and that the deposit is not counted.
- **Despesas de …:** a sentence with the total and the type with the most spending, then a table of
  the types with spending, largest first. A year without expenses says so.
- **Imóveis:** one line per property in words: its rooms, the contracts running today, and the
  contracts that start or end in the year; an archived property says so.
- **Atividade** (`/activity`): one panel per day, "Hoje" and "Ontem" by name, each entry a sentence
  with its time and area ("10:42 Você registou um recebimento de renda." · Pagamentos). The person
  is "Você", another member "Outro membro", and the scheduled purge "A limpeza automática"; an
  action the website does not know reads "fez uma alteração". "Mostrar mais antigos" loads the next
  page. The description says that entries are kept for one year.
- **Access:** Relatórios appears in the navigation with access to Pagamentos, Despesas, or Imóveis,
  and shows only the reports whose areas the member can read; the property report also needs
  Contratos. Atividade appears only with access to that area. A failed report offers "Tentar
  novamente".

The reports cannot yet be narrowed to one property or type, printed, or exported, and the activity
does not name other members or link to the records.

## Implemented deleted-items page

"Itens eliminados" (`/deleted-items`) lists the records deleted in the last 30 days that the member
may see. The owner chose this of four variants on 2026-12-13.

- **Most urgent first:** when a record the member may recover has seven days left or fewer, a box at
  the top names it, says when it disappears for ever, and offers "Recuperar".
- **The other records** follow in one list, the one that disappears first at the top, each with its
  kind, the day it was deleted, and the last day to recover it. Seven days or fewer show as
  "Atenção: faltam 2 dias", in words as well as color.
- **Recovering** takes one press and asks for no confirmation, because it loses nothing. The page
  then says what was recovered, adds that deleted rooms and documents are recovered one by one, and
  moves the focus to that message.
- **A record of another deleted record,** such as a room of a deleted property, has no button and
  names the record to recover first. When the member cannot see that other record, the API refuses
  and the page explains why.
- **Access:** a Viewer of an area sees its records without the button, and is told to ask the owner.
- **Names:** the API names contracts, rents, receipts, and deposit records by their dates; the page
  shows those dates in the person's format. An unknown kind shows as "Registo".
- **A list that is out of date:** when a record was already recovered or removed, the page says so
  and loads the list again.

A record cannot be deleted permanently before its 30 days end, and nothing recovers a record
together with its rooms or documents.

## Implemented themes

All five themes have token values in `apps/web/app/globals.css`. A theme changes colors, radii, and
shadows only; the browser tests confirm that the navigation and the position and size of the page
regions are identical in every theme.

- **Selector:** Definições → Preferências shows one card per theme with a miniature preview, the
  name, and a short description. The cards are a radio group, so the arrow keys move between them,
  and the saved theme carries a "Guardado" label in addition to the selection outline.
- **Preview and save:** choosing a card applies the theme to the page at once without saving.
  "Guardar" stores it with the other preferences. Leaving the page without saving returns to the
  saved theme. A failed save shows the error, keeps the chosen card selected for another attempt,
  and leaves the "Guardado" label on the theme that is really stored.
- **Source of truth:** the saved theme comes from the user's preferences in the database, so it
  follows the user to other devices and does not change with the selected account.
- **Browser cache:** after the preferences load, the website copies the saved theme name to local
  storage under `rent-hub.theme`. A small script in the page head applies it before the first paint,
  which avoids a flash of Ledger while the session loads. The script accepts only the five known
  names. When the preferences arrive they replace both the page theme and the cached name. Sign-out
  and an expired session remove the cached name and return the page to Ledger.
- **Contrast:** the browser tests compute the WCAG contrast ratio of the token pairs used for body
  text, secondary text, links, buttons, navigation, error notices, and disabled text (at least
  4.5:1), and for the focus outline and control borders (at least 3:1), in each theme. They check
  token pairs, not every rendered element; no screen reader or manual review has been done.
