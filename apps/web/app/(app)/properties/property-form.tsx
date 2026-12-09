'use client';

import {
  AREA_MAXIMUM_SQUARE_METERS,
  BEDROOMS_MAXIMUM,
  BUILDING_NUMBER_MAXIMUM_LENGTH,
  FLOOR_DOOR_MAXIMUM_LENGTH,
  LOCALITY_MAXIMUM_LENGTH,
  PROPERTY_ADDRESS_MAXIMUM_LENGTH,
  PROPERTY_NAME_MAXIMUM_LENGTH,
  PROPERTY_NOTES_MAXIMUM_LENGTH,
  PROPERTY_TYPES,
} from '@rent-hub/contracts';
import type {
  PropertyDetail,
  PropertyFields,
  PropertyType,
} from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';

import { FormError } from '../../_components/fields';
import { PageHeader, Panel } from '../../_components/page-header';
import { useSession } from '../../_components/session';
import type { ApiResult } from '../../_lib/api';
import {
  createProperty,
  getProperty,
  updateProperty,
} from '../../_lib/portfolio-api';
import { PagePathEnum } from '../../_lib/paths';

import {
  LoadFailure,
  TYPE_LABELS,
  TextField,
  portfolioFailure,
  useLoad,
  useRecordId,
  viewPropertyPath,
} from './portfolio-shared';

const POSTAL_CODE_PATTERN = /^[0-9]{4}-[0-9]{3}$/;

const POSTAL_CODE_LENGTH = 8;

const WHOLE_NUMBER_PATTERN = /^[0-9]{1,2}$/;

const DECIMAL_PATTERN = /^[0-9]+([.,][0-9]+)?$/;

const DECIMAL_COMMA = ',';

const DECIMAL_POINT = '.';

const NUMBER_MAXIMUM_LENGTH = 9;

type Field = keyof PropertyFields;

type Draft = Record<Field, string>;

type Problems = Partial<Record<Field, string>>;

const EMPTY: Draft = {
  address: '',
  areaSquareMeters: '',
  bedrooms: '',
  buildingNumber: '',
  floorDoor: '',
  locality: '',
  name: '',
  notes: '',
  postalCode: '',
  type: '',
};

const REQUIRED: Field[] = ['name', 'address', 'postalCode', 'locality'];

function toDraft(property: PropertyFields): Draft {
  return {
    address: property.address,
    areaSquareMeters:
      property.areaSquareMeters === null
        ? ''
        : String(property.areaSquareMeters).replace(
            DECIMAL_POINT,
            DECIMAL_COMMA,
          ),
    bedrooms: property.bedrooms === null ? '' : String(property.bedrooms),
    buildingNumber: property.buildingNumber ?? '',
    floorDoor: property.floorDoor ?? '',
    locality: property.locality,
    name: property.name,
    notes: property.notes ?? '',
    postalCode: property.postalCode,
    type: property.type ?? '',
  };
}

function optional(value: string): string | null {
  const trimmed = value.trim();

  return trimmed.length > 0 ? trimmed : null;
}

function typeOf(value: string): PropertyType | null {
  return PROPERTY_TYPES.find((candidate) => candidate === value) ?? null;
}

function check(draft: Draft): Problems {
  const problems: Problems = {};

  for (const field of REQUIRED) {
    if (draft[field].trim().length === 0) {
      problems[field] = MESSAGES.portfolioRequired;
    }
  }

  const postalCode = draft.postalCode.trim();

  if (postalCode.length > 0 && !POSTAL_CODE_PATTERN.test(postalCode)) {
    problems.postalCode = MESSAGES.portfolioInvalidPostalCode;
  }

  const bedrooms = draft.bedrooms.trim();

  if (bedrooms.length > 0 && !WHOLE_NUMBER_PATTERN.test(bedrooms)) {
    problems.bedrooms = MESSAGES.portfolioInvalidBedrooms;
  }

  const area = draft.areaSquareMeters.trim();

  if (area.length > 0) {
    const value = Number(area.replace(DECIMAL_COMMA, DECIMAL_POINT));

    if (
      !DECIMAL_PATTERN.test(area) ||
      value <= 0 ||
      value > AREA_MAXIMUM_SQUARE_METERS
    ) {
      problems.areaSquareMeters = MESSAGES.portfolioInvalidArea;
    }
  }

  return problems;
}

function toFields(draft: Draft): PropertyFields {
  const area = draft.areaSquareMeters.trim();

  const bedrooms = draft.bedrooms.trim();

  return {
    address: draft.address.trim(),
    areaSquareMeters:
      area.length > 0
        ? Number(area.replace(DECIMAL_COMMA, DECIMAL_POINT))
        : null,
    bedrooms: bedrooms.length > 0 ? Number(bedrooms) : null,
    buildingNumber: optional(draft.buildingNumber),
    floorDoor: optional(draft.floorDoor),
    locality: draft.locality.trim(),
    name: draft.name.trim(),
    notes: optional(draft.notes),
    postalCode: draft.postalCode.trim(),
    type: typeOf(draft.type),
  };
}

function isField(value: string): value is Field {
  return Object.hasOwn(EMPTY, value);
}

function PropertyForm({
  cancelHref,
  initial,
  save,
}: {
  cancelHref: string;
  initial: Draft;
  save: (fields: PropertyFields) => Promise<ApiResult<PropertyDetail>>;
}): ReactNode {
  const router = useRouter();

  const [draft, setDraft] = useState(initial);

  const [problems, setProblems] = useState<Problems>({});

  const [error, setError] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);

  const typeId = useId();

  const set = (field: Field) => (value: string) => {
    setDraft((previous) => ({ ...previous, [field]: value }));
  };

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();

    const found = check(draft);

    setProblems(found);

    if (Object.keys(found).length > 0) {
      setError(MESSAGES.portfolioFieldsInvalid);

      return;
    }

    setBusy(true);

    setError(null);

    void save(toFields(draft)).then((result) => {
      if (result.ok) {
        router.push(viewPropertyPath(result.data.id));

        return;
      }

      setBusy(false);

      setError(portfolioFailure(result));

      setProblems(
        Object.fromEntries(
          result.fields
            .filter(isField)
            .map((field) => [field, MESSAGES.portfolioInvalidValue]),
        ),
      );
    });
  };

  return (
    <form className="form" noValidate onSubmit={submit}>
      <FormError message={error} />
      <TextField
        error={problems.name}
        help={MESSAGES.portfolioNameHelp}
        label={MESSAGES.portfolioNameLabel}
        maxLength={PROPERTY_NAME_MAXIMUM_LENGTH}
        onChange={set('name')}
        value={draft.name}
      />
      <TextField
        autoComplete="address-line1"
        error={problems.address}
        label={MESSAGES.portfolioAddressLabel}
        maxLength={PROPERTY_ADDRESS_MAXIMUM_LENGTH}
        onChange={set('address')}
        value={draft.address}
      />
      <TextField
        error={problems.buildingNumber}
        label={MESSAGES.portfolioBuildingNumberLabel}
        maxLength={BUILDING_NUMBER_MAXIMUM_LENGTH}
        onChange={set('buildingNumber')}
        value={draft.buildingNumber}
      />
      <TextField
        error={problems.floorDoor}
        label={MESSAGES.portfolioFloorDoorLabel}
        maxLength={FLOOR_DOOR_MAXIMUM_LENGTH}
        onChange={set('floorDoor')}
        value={draft.floorDoor}
      />
      <TextField
        autoComplete="postal-code"
        error={problems.postalCode}
        help={MESSAGES.portfolioPostalCodeHelp}
        label={MESSAGES.portfolioPostalCodeLabel}
        maxLength={POSTAL_CODE_LENGTH}
        onChange={set('postalCode')}
        value={draft.postalCode}
      />
      <TextField
        autoComplete="address-level2"
        error={problems.locality}
        label={MESSAGES.portfolioLocalityLabel}
        maxLength={LOCALITY_MAXIMUM_LENGTH}
        onChange={set('locality')}
        value={draft.locality}
      />
      <div className="field">
        <label className="field__label" htmlFor={typeId}>
          {MESSAGES.portfolioTypeLabel}
        </label>
        <select
          className="select"
          id={typeId}
          onChange={(event) => set('type')(event.target.value)}
          value={draft.type}
        >
          <option value="">{MESSAGES.portfolioTypeNone}</option>
          {PROPERTY_TYPES.map((type) => (
            <option key={type} value={type}>
              {TYPE_LABELS[type]}
            </option>
          ))}
        </select>
      </div>
      <TextField
        error={problems.bedrooms}
        inputMode="numeric"
        label={MESSAGES.portfolioBedroomsLabel}
        maxLength={String(BEDROOMS_MAXIMUM).length}
        onChange={set('bedrooms')}
        value={draft.bedrooms}
      />
      <TextField
        error={problems.areaSquareMeters}
        help={MESSAGES.portfolioAreaHelp}
        inputMode="decimal"
        label={MESSAGES.portfolioAreaLabel}
        maxLength={NUMBER_MAXIMUM_LENGTH}
        onChange={set('areaSquareMeters')}
        value={draft.areaSquareMeters}
      />
      <TextField
        error={problems.notes}
        label={MESSAGES.portfolioNotesLabel}
        maxLength={PROPERTY_NOTES_MAXIMUM_LENGTH}
        multiline
        onChange={set('notes')}
        value={draft.notes}
      />
      <div className="form__actions">
        <button
          className="button button--primary"
          disabled={busy}
          type="submit"
        >
          {MESSAGES.save}
        </button>
        <Link className="button" href={cancelHref}>
          {MESSAGES.cancel}
        </Link>
      </div>
    </form>
  );
}

export function NewProperty(): ReactNode {
  const { account } = useSession();

  return (
    <>
      <PageHeader
        description={MESSAGES.portfolioPropertyFormDescription}
        title={MESSAGES.portfolioNewPropertyTitle}
      />
      <Panel title={MESSAGES.portfolioDetailsTitle}>
        <PropertyForm
          cancelHref={PagePathEnum.PROPERTIES}
          initial={EMPTY}
          key={account.id}
          save={(fields) => createProperty(account.id, fields)}
        />
      </Panel>
    </>
  );
}

function EditLoaded({ propertyId }: { propertyId: string }): ReactNode {
  const { account } = useSession();

  const { retry, state } = useLoad(`${account.id}:${propertyId}`, () =>
    getProperty(account.id, propertyId),
  );

  if (state.status === 'loading') {
    return <p role="status">{MESSAGES.loading}</p>;
  }

  if (state.status === 'failed') {
    return <LoadFailure failure={state.failure} onRetry={retry} />;
  }

  if (state.data.archivedAt !== null) {
    return <p className="notice">{MESSAGES.portfolioArchivedNotice}</p>;
  }

  return (
    <PropertyForm
      cancelHref={viewPropertyPath(propertyId)}
      initial={toDraft(state.data)}
      save={(fields) => updateProperty(account.id, propertyId, fields)}
    />
  );
}

export function EditProperty(): ReactNode {
  const propertyId = useRecordId();

  return (
    <>
      <PageHeader
        description={MESSAGES.portfolioPropertyFormDescription}
        title={MESSAGES.portfolioEditPropertyTitle}
      />
      <Panel title={MESSAGES.portfolioDetailsTitle}>
        {propertyId ? (
          <EditLoaded key={propertyId} propertyId={propertyId} />
        ) : (
          <p className="notice">{MESSAGES.portfolioMissingRecord}</p>
        )}
      </Panel>
      <p>
        <Link className="link" href={PagePathEnum.PROPERTIES}>
          {MESSAGES.portfolioBackToList}
        </Link>
      </p>
    </>
  );
}
