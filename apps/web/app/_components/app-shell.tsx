'use client';

import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useId, useRef } from 'react';
import type { ReactNode } from 'react';

import { ROLE_LABELS, accountName } from '../_lib/messages';

import { Icon } from './icon';
import { isCurrent, visibleItems } from './navigation';
import type { NavigationItem } from './navigation';
import { useSession } from './session';

const MAIN_ID = 'conteudo';

function NavigationEntry({
  item,
  onNavigate,
  pathname,
}: {
  item: NavigationItem;
  onNavigate?: () => void;
  pathname: string;
}): ReactNode {
  if (item.href === null) {
    return (
      <span
        aria-disabled="true"
        className="nav__item nav__item--disabled"
        title={`${item.label}: ${MESSAGES.comingSoon}`}
      >
        <Icon name={item.icon} />
        <span className="nav__label">{item.label}</span>
        <span className="nav__soon">{MESSAGES.comingSoon}</span>
      </span>
    );
  }

  return (
    <Link
      aria-current={isCurrent(item, pathname) ? 'page' : undefined}
      className="nav__item"
      href={item.href}
      onClick={onNavigate}
      title={item.label}
    >
      <Icon name={item.icon} />
      <span className="nav__label">{item.label}</span>
    </Link>
  );
}

export function AppShell({ children }: { children: ReactNode }): ReactNode {
  const { account, accounts, selectAccount, signOut, user } = useSession();

  const pathname = usePathname();

  const accountSelectId = useId();

  const moreTitleId = useId();

  const more = useRef<HTMLDialogElement>(null);

  const items = visibleItems(account.access);

  const primary = items.filter((item) => item.primary);

  const secondary = items.filter((item) => !item.primary);

  const closeMore = (): void => more.current?.close();

  return (
    <div className="shell">
      <a className="skip-link" href={`#${MAIN_ID}`}>
        {MESSAGES.skipToContent}
      </a>

      <nav aria-label={MESSAGES.navMain} className="side">
        <p className="brand">
          <span aria-hidden="true" className="brand__mark">
            RH
          </span>
          <span className="brand__name">{MESSAGES.productName}</span>
        </p>
        <ul className="nav">
          {items.map((item) => (
            <li key={item.key}>
              <NavigationEntry item={item} pathname={pathname} />
            </li>
          ))}
        </ul>
      </nav>

      <header className="topbar">
        <div className="field field--inline">
          <label className="field__label" htmlFor={accountSelectId}>
            {MESSAGES.accountSelectorLabel}
          </label>
          <select
            className="select"
            id={accountSelectId}
            onChange={(event) => selectAccount(event.target.value)}
            value={account.id}
          >
            {accounts.map((candidate) => (
              <option key={candidate.id} value={candidate.id}>
                {`${accountName(candidate)} (${ROLE_LABELS[candidate.role]})`}
              </option>
            ))}
          </select>
        </div>
        <div className="topbar__user">
          <p className="topbar__email">
            <span className="visually-hidden">{`${MESSAGES.userMenuLabel} `}</span>
            {user.email}
          </p>
          <button
            className="button button--quiet"
            onClick={() => void signOut()}
            type="button"
          >
            {MESSAGES.signOut}
          </button>
        </div>
      </header>

      <main className="content" id={MAIN_ID} tabIndex={-1}>
        {children}
      </main>

      <nav aria-label={MESSAGES.navMain} className="bottom">
        <ul className="bottom__list">
          {primary.map((item) => (
            <li key={item.key}>
              <NavigationEntry item={item} pathname={pathname} />
            </li>
          ))}
          <li>
            <button
              aria-haspopup="dialog"
              className="nav__item nav__item--button"
              onClick={() => more.current?.showModal()}
              type="button"
            >
              <Icon name="more" />
              <span className="nav__label">{MESSAGES.navMore}</span>
            </button>
          </li>
        </ul>
      </nav>

      <dialog aria-labelledby={moreTitleId} className="sheet" ref={more}>
        <div className="sheet__header">
          <h2 className="sheet__title" id={moreTitleId}>
            {MESSAGES.navMoreTitle}
          </h2>
          <button
            className="button button--quiet"
            onClick={closeMore}
            type="button"
          >
            {MESSAGES.navMoreClose}
          </button>
        </div>
        <ul className="nav nav--sheet">
          {secondary.map((item) => (
            <li key={item.key}>
              <NavigationEntry
                item={item}
                onNavigate={closeMore}
                pathname={pathname}
              />
            </li>
          ))}
        </ul>
      </dialog>
    </div>
  );
}
