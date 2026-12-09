'use client';

import type { Tenant } from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';

import { FormError } from '../../_components/fields';
import { PageHeader, Panel } from '../../_components/page-header';
import { useSession } from '../../_components/session';
import { getTenant, updateTenant } from '../../_lib/portfolio-api';
import { PagePathEnum } from '../../_lib/paths';

import {
  LoadFailure,
  portfolioFailure,
  useLoad,
  usePropertyId,
  useRecordId,
  viewPropertyPath,
} from './portfolio-shared';
import {
  TenantInputs,
  checkTenant,
  serverTenantProblems,
  toTenantDraft,
  toTenantFields,
} from './tenant-fields';
import type { TenantProblems } from './tenant-fields';

function TenantForm({
  accountId,
  returnHref,
  tenant,
}: {
  accountId: string;
  returnHref: string;
  tenant: Tenant;
}): ReactNode {
  const router = useRouter();

  const [draft, setDraft] = useState(() => toTenantDraft(tenant));

  const [problems, setProblems] = useState<TenantProblems>({});

  const [error, setError] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();

    const found = checkTenant(draft);

    setProblems(found);

    if (Object.keys(found).length > 0) {
      setError(MESSAGES.portfolioFieldsInvalid);

      return;
    }

    setBusy(true);

    setError(null);

    void updateTenant(accountId, tenant.id, toTenantFields(draft)).then(
      (result) => {
        if (result.ok) {
          router.push(returnHref);

          return;
        }

        setBusy(false);

        setError(portfolioFailure(result));

        setProblems(serverTenantProblems(result.fields));
      },
    );
  };

  if (tenant.archivedAt !== null) {
    return <p className="notice">{MESSAGES.portfolioErrorArchived}</p>;
  }

  return (
    <form className="form" noValidate onSubmit={submit}>
      <FormError message={error} />
      <TenantInputs draft={draft} onChange={setDraft} problems={problems} />
      <div className="form__actions">
        <button
          className="button button--primary"
          disabled={busy}
          type="submit"
        >
          {MESSAGES.save}
        </button>
        <Link className="button" href={returnHref}>
          {MESSAGES.cancel}
        </Link>
      </div>
    </form>
  );
}

function Loaded({
  returnHref,
  tenantId,
}: {
  returnHref: string;
  tenantId: string;
}): ReactNode {
  const { account } = useSession();

  const { retry, state } = useLoad(`${account.id}:${tenantId}`, () =>
    getTenant(account.id, tenantId),
  );

  if (state.status === 'loading') {
    return <p role="status">{MESSAGES.loading}</p>;
  }

  if (state.status === 'failed') {
    return <LoadFailure failure={state.failure} onRetry={retry} />;
  }

  return (
    <TenantForm
      accountId={account.id}
      returnHref={returnHref}
      tenant={state.data}
    />
  );
}

export function EditTenant(): ReactNode {
  const tenantId = useRecordId();

  const propertyId = usePropertyId();

  const returnHref = propertyId
    ? viewPropertyPath(propertyId)
    : PagePathEnum.PROPERTIES;

  return (
    <>
      <PageHeader
        description={MESSAGES.portfolioTenantFormDescription}
        title={MESSAGES.portfolioEditTenantTitle}
      />
      <Panel title={MESSAGES.portfolioTenantsTitle}>
        {tenantId ? (
          <Loaded key={tenantId} returnHref={returnHref} tenantId={tenantId} />
        ) : (
          <p className="notice">{MESSAGES.portfolioMissingRecord}</p>
        )}
      </Panel>
      <p>
        <Link className="link" href={returnHref}>
          {propertyId
            ? MESSAGES.portfolioBackToProperty
            : MESSAGES.portfolioBackToList}
        </Link>
      </p>
    </>
  );
}
