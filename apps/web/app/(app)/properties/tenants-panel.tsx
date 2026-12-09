'use client';

import type { Tenant } from '@rent-hub/contracts';
import { LOCALE, MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import { useId, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';

import { ConfirmDialog } from '../../_components/confirm-dialog';
import { FormError } from '../../_components/fields';
import { Panel } from '../../_components/page-header';
import type { ApiResult } from '../../_lib/api';
import {
  addPropertyTenant,
  listPropertyTenants,
  listTenants,
  removePropertyTenant,
} from '../../_lib/portfolio-api';
import { SeparatorEnum } from '../../_lib/text';

import {
  LoadFailure,
  editTenantPath,
  portfolioFailure,
  useLoad,
} from './portfolio-shared';
import {
  EMPTY_TENANT,
  TenantInputs,
  checkTenant,
  serverTenantProblems,
  toTenantFields,
} from './tenant-fields';
import type { TenantProblems } from './tenant-fields';

const EXISTING_MODE = 'existing';

const NEW_MODE = 'new';

type Mode = typeof EXISTING_MODE | typeof NEW_MODE;

interface Data {
  // Tenants of the account that can still be added; empty for a member who cannot add.
  available: Tenant[];
  linked: Tenant[];
}

function byName(first: Tenant, second: Tenant): number {
  return first.name.localeCompare(second.name, LOCALE);
}

function contact(tenant: Tenant): string {
  return [tenant.email, tenant.phone]
    .filter((entry) => entry !== null)
    .join(SeparatorEnum.LABEL);
}

async function load(
  accountId: string,
  propertyId: string,
  canAdd: boolean,
): Promise<ApiResult<Data>> {
  const linked = await listPropertyTenants(accountId, propertyId);

  if (!linked.ok) return linked;

  if (!canAdd)
    return { data: { available: [], linked: linked.data }, ok: true };

  const all = await listTenants(accountId);

  if (!all.ok) return all;

  return {
    data: {
      available: all.data.filter(
        (tenant) => !linked.data.some((other) => other.id === tenant.id),
      ),
      linked: linked.data,
    },
    ok: true,
  };
}

function AddTenant({
  accountId,
  available,
  onAdded,
  propertyId,
}: {
  accountId: string;
  available: Tenant[];
  onAdded: (tenant: Tenant) => void;
  propertyId: string;
}): ReactNode {
  const [mode, setMode] = useState<Mode>(
    available.length > 0 ? EXISTING_MODE : NEW_MODE,
  );

  const [selected, setSelected] = useState('');

  const [draft, setDraft] = useState(EMPTY_TENANT);

  const [problems, setProblems] = useState<TenantProblems>({});

  const [error, setError] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);

  const group = useId();

  const selectId = useId();

  const chosen =
    available.find((tenant) => tenant.id === selected) ?? available[0];

  const send = (body: Record<string, unknown>): void => {
    setBusy(true);

    setError(null);

    void addPropertyTenant(accountId, propertyId, body).then((result) => {
      setBusy(false);

      if (!result.ok) {
        setError(portfolioFailure(result));

        setProblems(serverTenantProblems(result.fields));

        return;
      }

      setDraft(EMPTY_TENANT);

      setSelected('');

      onAdded(result.data);
    });
  };

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();

    if (mode === EXISTING_MODE) {
      if (chosen) send({ tenantId: chosen.id });

      return;
    }

    const found = checkTenant(draft);

    setProblems(found);

    if (Object.keys(found).length > 0) {
      setError(MESSAGES.portfolioFieldsInvalid);

      return;
    }

    send({ ...toTenantFields(draft) });
  };

  return (
    <form className="form" noValidate onSubmit={submit}>
      <h3 className="people__editing">{MESSAGES.portfolioAddTenant}</h3>
      <FormError message={error} />
      <fieldset className="choice">
        <legend className="visually-hidden">
          {MESSAGES.portfolioAddTenant}
        </legend>
        {[
          { label: MESSAGES.portfolioChooseExisting, value: EXISTING_MODE },
          { label: MESSAGES.portfolioCreateNewTenant, value: NEW_MODE },
        ].map((option) => (
          <label className="choice__option" key={option.value}>
            <input
              checked={mode === option.value}
              name={group}
              onChange={() => {
                setMode(option.value === NEW_MODE ? NEW_MODE : EXISTING_MODE);

                setError(null);

                setProblems({});
              }}
              type="radio"
              value={option.value}
            />
            {option.label}
          </label>
        ))}
      </fieldset>
      {mode === EXISTING_MODE && available.length === 0 ? (
        <p className="notice">{MESSAGES.portfolioNoTenantsToChoose}</p>
      ) : null}
      {mode === EXISTING_MODE && chosen ? (
        <div className="field">
          <label className="field__label" htmlFor={selectId}>
            {MESSAGES.portfolioChooseTenantLabel}
          </label>
          <select
            className="select"
            id={selectId}
            onChange={(event) => setSelected(event.target.value)}
            value={chosen.id}
          >
            {available.map((tenant) => (
              <option key={tenant.id} value={tenant.id}>
                {tenant.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      {mode === NEW_MODE ? (
        <TenantInputs draft={draft} onChange={setDraft} problems={problems} />
      ) : null}
      <div className="form__actions">
        <button
          className="button"
          disabled={busy || (mode === EXISTING_MODE && !chosen)}
          type="submit"
        >
          {MESSAGES.portfolioAddTenant}
        </button>
      </div>
    </form>
  );
}

export function TenantsPanel({
  accountId,
  announce,
  canAdd,
  propertyId,
}: {
  accountId: string;
  announce: (message: string) => void;
  canAdd: boolean;
  propertyId: string;
}): ReactNode {
  const { retry, setData, state } = useLoad(
    `${accountId}:${propertyId}:${canAdd}`,
    () => load(accountId, propertyId, canAdd),
  );

  const [removing, setRemoving] = useState<Tenant | null>(null);

  const [error, setError] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);

  const stop = (): void => {
    setRemoving(null);

    setError(null);
  };

  if (state.status === 'loading') {
    return (
      <Panel title={MESSAGES.portfolioTenantsTitle}>
        <p role="status">{MESSAGES.loading}</p>
      </Panel>
    );
  }

  if (state.status === 'failed') {
    return (
      <Panel title={MESSAGES.portfolioTenantsTitle}>
        <LoadFailure failure={state.failure} onRetry={retry} />
      </Panel>
    );
  }

  const { available, linked } = state.data;

  const remove = (): void => {
    if (!removing) return;

    setBusy(true);

    setError(null);

    void removePropertyTenant(accountId, propertyId, removing.id).then(
      (result) => {
        setBusy(false);

        if (!result.ok) {
          setError(portfolioFailure(result));

          return;
        }

        setData({
          available:
            removing.archivedAt === null
              ? [...available, removing].sort(byName)
              : available,
          linked: linked.filter((tenant) => tenant.id !== removing.id),
        });

        setRemoving(null);

        announce(MESSAGES.portfolioTenantRemoved);
      },
    );
  };

  return (
    <Panel
      description={MESSAGES.portfolioTenantsDescription}
      title={MESSAGES.portfolioTenantsTitle}
    >
      {linked.length === 0 ? (
        <p className="notice">{MESSAGES.portfolioNoTenants}</p>
      ) : (
        <ul className="people">
          {linked.map((tenant) => (
            <li className="people__item" key={tenant.id}>
              <div className="people__head">
                <span className="people__name">{tenant.name}</span>
                {tenant.archivedAt !== null ? (
                  <span className="badge">{MESSAGES.portfolioArchived}</span>
                ) : null}
              </div>
              {contact(tenant) ? (
                <p className="people__summary">{contact(tenant)}</p>
              ) : null}
              {canAdd ? (
                <div className="form__actions">
                  {tenant.archivedAt === null ? (
                    <Link
                      aria-label={`${MESSAGES.portfolioEdit}: ${tenant.name}`}
                      className="button"
                      href={editTenantPath(tenant.id, propertyId)}
                    >
                      {MESSAGES.portfolioEdit}
                    </Link>
                  ) : null}
                  <button
                    aria-label={`${MESSAGES.portfolioRemoveTenant}: ${tenant.name}`}
                    className="button button--danger"
                    onClick={() => {
                      setError(null);

                      setRemoving(tenant);
                    }}
                    type="button"
                  >
                    {MESSAGES.portfolioRemoveTenant}
                  </button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {canAdd ? (
        <AddTenant
          accountId={accountId}
          available={available}
          key={available.length}
          onAdded={(tenant) => {
            setData({
              available: available.filter((other) => other.id !== tenant.id),
              linked: [...linked, tenant].sort(byName),
            });

            announce(MESSAGES.portfolioTenantAdded);
          }}
          propertyId={propertyId}
        />
      ) : null}
      <ConfirmDialog
        busy={busy}
        confirmLabel={MESSAGES.portfolioRemoveTenantTitle}
        description={`${removing?.name ?? ''} ${MESSAGES.portfolioRemoveTenantConfirm}`}
        error={removing ? error : null}
        onCancel={stop}
        onConfirm={remove}
        open={removing !== null}
        title={MESSAGES.portfolioRemoveTenantTitle}
      />
    </Panel>
  );
}
