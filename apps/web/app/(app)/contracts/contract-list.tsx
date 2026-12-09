'use client';

import type { Contract } from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  AccessLevelEnum,
  ContractStatusEnum,
  RenewalStateEnum,
} from '@rent-hub/contracts';

import { PageHeader, Panel } from '../../_components/page-header';
import { useSession } from '../../_components/session';
import { listContracts } from '../../_lib/contracts-api';
import { useLoad } from '../properties/portfolio-shared';
import { PagePathEnum } from '../../_lib/paths';

import {
  ContractLoadFailure,
  STATUS_LABELS,
  signerNames,
  spaceName,
  useDay,
  viewContractPath,
} from './contracts-shared';

const TABS = [
  {
    href: PagePathEnum.CONTRACTS,
    label: MESSAGES.contractListCurrent,
    past: false,
  },
  {
    href: PagePathEnum.PAST_CONTRACTS,
    label: MESSAGES.contractListPast,
    past: true,
  },
];

function isCurrent(contract: Contract): boolean {
  return (
    contract.status === ContractStatusEnum.DRAFT ||
    contract.status === ContractStatusEnum.SIGNED ||
    contract.renewal.state === RenewalStateEnum.UPCOMING
  );
}

function Rows({ contracts }: { contracts: Contract[] }): ReactNode {
  const day = useDay();

  return (
    <table className="table">
      <thead>
        <tr>
          <th scope="col">{MESSAGES.contractColumnSpace}</th>
          <th className="table__wide" scope="col">
            {MESSAGES.contractColumnTenants}
          </th>
          <th className="table__wide" scope="col">
            {MESSAGES.contractColumnPeriod}
          </th>
          <th scope="col">{MESSAGES.contractColumnStatus}</th>
        </tr>
      </thead>
      <tbody>
        {contracts.map((contract) => (
          <tr key={contract.id}>
            <th scope="row">
              <Link className="link" href={viewContractPath(contract.id)}>
                {spaceName(contract)}
              </Link>
            </th>
            <td className="table__wide">{signerNames(contract)}</td>
            <td className="table__wide">
              {day(contract.startDate)} {MESSAGES.contractDateTo}{' '}
              {day(contract.effectiveEndDate)}
            </td>
            <td>
              <span className="badge">{STATUS_LABELS[contract.status]}</span>
              {contract.renewal.state === RenewalStateEnum.UPCOMING ? (
                <p className="table__note">
                  {MESSAGES.contractRenewalToDecide}
                </p>
              ) : null}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function ContractList({ past }: { past: boolean }): ReactNode {
  const { account } = useSession();

  const { retry, state } = useLoad(account.id, () => listContracts(account.id));

  const canEdit = account.access.contracts === AccessLevelEnum.EDITOR;

  const shown =
    state.status === 'ready'
      ? state.data.filter((contract) => isCurrent(contract) !== past)
      : [];

  return (
    <>
      <PageHeader
        actions={
          canEdit ? (
            <Link
              className="button button--primary"
              href={PagePathEnum.NEW_CONTRACT}
            >
              {MESSAGES.contractAdd}
            </Link>
          ) : undefined
        }
        description={MESSAGES.contractListDescription}
        title={MESSAGES.areaContracts}
      />
      <nav aria-label={MESSAGES.contractListTabsLabel} className="tabs">
        <ul className="tabs__list">
          {TABS.map((tab) => (
            <li key={tab.href}>
              <Link
                aria-current={tab.past === past ? 'page' : undefined}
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
        title={past ? MESSAGES.contractListPast : MESSAGES.contractListCurrent}
      >
        {state.status === 'loading' ? (
          <p role="status">{MESSAGES.loading}</p>
        ) : null}
        {state.status === 'failed' ? (
          <ContractLoadFailure failure={state.failure} onRetry={retry} />
        ) : null}
        {state.status === 'ready' && shown.length === 0 ? (
          <p className="notice">
            {past ? MESSAGES.contractPastEmpty : MESSAGES.contractEmpty}
          </p>
        ) : null}
        {shown.length > 0 ? <Rows contracts={shown} /> : null}
      </Panel>
    </>
  );
}
