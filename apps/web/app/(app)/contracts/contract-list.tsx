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

import { ListTabs, PageHeader, Panel, useSession } from '../../_components';
import { PagePathEnum, listContracts } from '../../_lib';
import { LoadPending, useLoad } from '../properties';

import {
  ContractColumns,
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
          <ContractColumns />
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
      <ListTabs
        label={MESSAGES.contractListTabsLabel}
        tabs={TABS.map((tab) => ({ ...tab, current: tab.past === past }))}
      />
      <Panel
        title={past ? MESSAGES.contractListPast : MESSAGES.contractListCurrent}
      >
        {state.status === 'ready' ? null : (
          <LoadPending
            failure={ContractLoadFailure}
            onRetry={retry}
            state={state}
          />
        )}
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
