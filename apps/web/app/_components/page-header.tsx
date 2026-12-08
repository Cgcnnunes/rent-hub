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
