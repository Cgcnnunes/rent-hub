'use client';

import type { Property } from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { AccessLevelEnum } from '@rent-hub/contracts';

import { PageHeader, Panel } from '../../_components/page-header';
import { useSession } from '../../_components/session';
import { listProperties } from '../../_lib/portfolio-api';
import { PagePathEnum } from '../../_lib/paths';

import {
  LoadFailure,
  TYPE_LABELS,
  useLoad,
  viewPropertyPath,
} from './portfolio-shared';

const TABS = [
  {
    archived: false,
    href: PagePathEnum.PROPERTIES,
    label: MESSAGES.portfolioListActive,
  },
  {
    archived: true,
    href: PagePathEnum.ARCHIVED_PROPERTIES,
    label: MESSAGES.portfolioListArchived,
  },
];

function Rows({ properties }: { properties: Property[] }): ReactNode {
  return (
    <table className="table">
      <thead>
        <tr>
          <th scope="col">{MESSAGES.portfolioColumnName}</th>
          <th scope="col">{MESSAGES.portfolioColumnLocality}</th>
          <th className="table__wide" scope="col">
            {MESSAGES.portfolioColumnType}
          </th>
          <th className="table__wide" scope="col">
            {MESSAGES.portfolioColumnRooms}
          </th>
        </tr>
      </thead>
      <tbody>
        {properties.map((property) => (
          <tr key={property.id}>
            <th scope="row">
              <Link className="link" href={viewPropertyPath(property.id)}>
                {property.name}
              </Link>
            </th>
            <td>{property.locality}</td>
            <td className="table__wide">
              {property.type
                ? TYPE_LABELS[property.type]
                : MESSAGES.portfolioNotIndicated}
            </td>
            <td className="table__wide">
              {property.roomCount > 0
                ? property.roomCount
                : MESSAGES.portfolioWholeProperty}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function PropertyList({ archived }: { archived: boolean }): ReactNode {
  const { account } = useSession();

  const { retry, state } = useLoad(`${account.id}:${archived}`, () =>
    listProperties(account.id, archived),
  );

  const canEdit = account.access.properties === AccessLevelEnum.EDITOR;

  return (
    <>
      <PageHeader
        actions={
          canEdit ? (
            <Link
              className="button button--primary"
              href={PagePathEnum.NEW_PROPERTY}
            >
              {MESSAGES.portfolioAddProperty}
            </Link>
          ) : undefined
        }
        description={MESSAGES.portfolioListDescription}
        title={MESSAGES.areaProperties}
      />
      <nav aria-label={MESSAGES.portfolioListTabsLabel} className="tabs">
        <ul className="tabs__list">
          {TABS.map((tab) => (
            <li key={tab.href}>
              <Link
                aria-current={tab.archived === archived ? 'page' : undefined}
                className="tabs__item"
                href={tab.href}
              >
                {tab.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <Panel
        title={
          archived
            ? MESSAGES.portfolioListArchived
            : MESSAGES.portfolioListActive
        }
      >
        {state.status === 'loading' ? (
          <p role="status">{MESSAGES.loading}</p>
        ) : null}
        {state.status === 'failed' ? (
          <LoadFailure failure={state.failure} onRetry={retry} />
        ) : null}
        {state.status === 'ready' && state.data.length === 0 ? (
          <p className="notice">
            {archived
              ? MESSAGES.portfolioArchivedEmpty
              : MESSAGES.portfolioEmpty}
          </p>
        ) : null}
        {state.status === 'ready' && state.data.length > 0 ? (
          <Rows properties={state.data} />
        ) : null}
      </Panel>
    </>
  );
}
