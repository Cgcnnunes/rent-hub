'use client';

import { AccessLevelEnum } from '@rent-hub/contracts';
import type { AccountSummary, Area } from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import type { ReactNode } from 'react';

import { PageHeader, useSession } from '../../_components';
import type { ApiResult } from '../../_lib';

import { LoadPending, useLoad, useRecordId } from './portfolio-shared';
import type { FailureView } from './portfolio-shared';

// What a record page shows once its data has loaded.
export interface RecordContentProps<Data> {
  accountId: string;
  data: Data;
  setData: (data: Data) => void;
}

type RecordLoader<Data> = (
  recordId: string,
  account: AccountSummary,
) => Promise<ApiResult<Data>>;

interface RecordSettings<Data> {
  content: (props: RecordContentProps<Data>) => ReactNode;
  // The area a person must edit to see the page; a reader is told the page is not for them.
  editorOf?: Area;
  failure: FailureView;
  load: RecordLoader<Data>;
}

function Loaded<Data>({
  content: Content,
  editorOf,
  failure,
  load,
  recordId,
}: RecordSettings<Data> & { recordId: string }): ReactNode {
  const { account } = useSession();

  const { retry, setData, state } = useLoad(recordId, () =>
    load(recordId, account),
  );

  if (state.status !== 'ready') {
    return <LoadPending failure={failure} onRetry={retry} state={state} />;
  }

  if (editorOf && account.access[editorOf] !== AccessLevelEnum.EDITOR) {
    return <p className="notice">{MESSAGES.portfolioErrorForbidden}</p>;
  }

  return <Content accountId={account.id} data={state.data} setData={setData} />;
}

// A page about the record the address names, with a link back to its list.
export function RecordPage<Data>({
  back,
  description,
  title,
  ...settings
}: RecordSettings<Data> & {
  back: ReactNode;
  description: string;
  title: string;
}): ReactNode {
  const recordId = useRecordId();

  return (
    <>
      <PageHeader description={description} title={title} />
      {recordId ? (
        <Loaded key={recordId} recordId={recordId} {...settings} />
      ) : (
        <p className="notice">{MESSAGES.portfolioMissingRecord}</p>
      )}
      {back}
    </>
  );
}
