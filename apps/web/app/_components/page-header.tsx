import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import { useId } from 'react';
import type { ReactNode } from 'react';

export function PageHeader({
  actions,
  description,
  title,
}: {
  actions?: ReactNode;
  description: string;
  title: string;
}): ReactNode {
  return (
    <header className="page-header">
      <div>
        <h1 className="page-header__title">{title}</h1>
        <p className="page-header__description">{description}</p>
      </div>
      {actions ? <div className="page-header__actions">{actions}</div> : null}
    </header>
  );
}

export function Panel({
  children,
  description,
  title,
}: {
  children: ReactNode;
  description?: string;
  title: string;
}): ReactNode {
  return (
    <section className="panel">
      <h2 className="panel__title">{title}</h2>
      {description ? <p className="panel__description">{description}</p> : null}
      {children}
    </section>
  );
}

export function Card({
  label,
  value,
}: {
  label: string;
  value: string;
}): ReactNode {
  return (
    <div className="card">
      <p className="card__label">{label}</p>
      <p className="card__value">{value}</p>
    </div>
  );
}

// A highlighted next step with one link that starts it.
export function NextStep({
  href,
  label,
  text,
  title,
}: {
  href: string;
  label: string;
  text: string;
  title: string;
}): ReactNode {
  return (
    <section className="next">
      <h2 className="panel__title">{title}</h2>
      <p>{text}</p>
      <div className="form__actions">
        <Link className="button button--primary" href={href}>
          {label}
        </Link>
      </div>
    </section>
  );
}

// A label and its value; a missing value shows as not indicated.
export interface DetailEntry {
  label: string;
  value: string | null;
}

export function DetailList({
  entries,
}: {
  entries: readonly DetailEntry[];
}): ReactNode {
  return (
    <dl className="preview">
      {entries.map((entry) => (
        <div key={entry.label}>
          <dt>{entry.label}</dt>
          <dd>{entry.value ?? MESSAGES.portfolioNotIndicated}</dd>
        </div>
      ))}
    </dl>
  );
}

// A highlighted section that says what happens next, with the buttons that move it forward.
export function NextSection({
  children,
  text,
  title,
}: {
  children?: ReactNode;
  text: string;
  title: string;
}): ReactNode {
  const titleId = useId();

  return (
    <section aria-labelledby={titleId} className="next">
      <h2 className="panel__title" id={titleId}>
        {title}
      </h2>
      <p>{text}</p>
      {children}
    </section>
  );
}

export interface ListTab {
  current: boolean;
  href: string;
  label: string;
}

// Links between the views of a list; the current one is marked as the page.
export function ListTabs({
  label,
  tabs,
}: {
  label: string;
  tabs: readonly ListTab[];
}): ReactNode {
  return (
    <nav aria-label={label} className="tabs">
      <ul className="tabs__list">
        {tabs.map((tab) => (
          <li key={tab.href}>
            <Link
              aria-current={tab.current ? 'page' : undefined}
              className="tabs__item"
              href={tab.href}
            >
              {tab.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
