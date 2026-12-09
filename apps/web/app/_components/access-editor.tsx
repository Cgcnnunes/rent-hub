'use client';

import { ACCESS_LEVELS, AREAS } from '@rent-hub/contracts';
import type { AccessLevel, AreaAccess } from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import { useId } from 'react';
import type { ReactNode } from 'react';

import { AREA_LABELS, LEVEL_LABELS } from '../_lib/messages';
import { SeparatorEnum } from '../_lib/text';

// The summary names the widest access first.
const SUMMARY_LEVELS = [...ACCESS_LEVELS].reverse();

export function uniformAccess(level: AccessLevel): AreaAccess {
  return {
    activity: level,
    contracts: level,
    documents: level,
    expenses: level,
    maintenance: level,
    notifications: level,
    payments: level,
    properties: level,
    tenants: level,
  };
}

// One line such as "Editor: 2 · Leitor: 7", or "Leitor em todas as áreas".
export function accessSummary(access: AreaAccess): string {
  const counts = SUMMARY_LEVELS.map((level) => ({
    count: AREAS.filter((area) => access[area] === level).length,
    level,
  })).filter((entry) => entry.count > 0);

  const [only] = counts;

  if (only && counts.length === 1) {
    return `${LEVEL_LABELS[only.level]} ${MESSAGES.accessEveryArea}`;
  }

  return counts
    .map((entry) => `${LEVEL_LABELS[entry.level]}: ${entry.count}`)
    .join(SeparatorEnum.LABEL);
}

export function AccessDetails({ access }: { access: AreaAccess }): ReactNode {
  return (
    <details className="access-details">
      <summary>{MESSAGES.accessByArea}</summary>
      <dl className="access-list">
        {AREAS.map((area) => (
          <div className="access-list__row" key={area}>
            <dt>{AREA_LABELS[area]}</dt>
            <dd>{LEVEL_LABELS[access[area]]}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

export function AccessEditor({
  onChange,
  value,
}: {
  onChange: (access: AreaAccess) => void;
  value: AreaAccess;
}): ReactNode {
  const name = useId();

  return (
    <div className="access-editor">
      {AREAS.map((area) => (
        <fieldset className="access-editor__row" key={area}>
          <legend className="access-editor__area">{AREA_LABELS[area]}</legend>
          {ACCESS_LEVELS.map((level) => (
            <label className="access-editor__choice" key={level}>
              <input
                checked={value[area] === level}
                name={`${name}-${area}`}
                onChange={() => onChange({ ...value, [area]: level })}
                type="radio"
              />
              {LEVEL_LABELS[level]}
            </label>
          ))}
        </fieldset>
      ))}
    </div>
  );
}
