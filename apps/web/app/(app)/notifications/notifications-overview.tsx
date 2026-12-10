'use client';

import { ErrorCodeEnum } from '@rent-hub/contracts';
import type { Notification } from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import type { ReactNode } from 'react';

import {
  FormError,
  PageHeader,
  Panel,
  useActionStatus,
  useSession,
} from '../../_components';
import {
  PagePathEnum,
  listNotifications,
  setNotificationRead,
} from '../../_lib';
import type { NotificationList } from '../../_lib';
import { today, useDay } from '../contracts';
import { LoadPending, useLoad } from '../properties';

import {
  NotificationLoadFailure,
  byUrgency,
  notificationAction,
  notificationFailure,
  notificationText,
  notificationTitle,
  unreadSentence,
} from './notifications-shared';

// Marks an alert as read, or as unread again.
type Mark = (notification: Notification, read: boolean) => void;

interface RowProps {
  busy: boolean;
  day: (date: string) => string;
  mark: Mark;
  notification: Notification;
  now: string;
}

// The most urgent unread alert, with the link that deals with it first.
function NextAlert({
  busy,
  day,
  mark,
  notification,
  now,
}: RowProps): ReactNode {
  const action = notificationAction(notification);

  return (
    <section className="next">
      <h2 className="panel__title">{MESSAGES.notificationsNextTitle}</h2>
      <p className="next__headline">{notificationTitle(notification, now)}</p>
      <p>{notificationText(notification, day)}</p>
      <div className="form__actions">
        <Link className="button button--primary" href={action.href}>
          {action.label}
        </Link>
        <button
          className="button"
          disabled={busy}
          onClick={() => mark(notification, true)}
          type="button"
        >
          {MESSAGES.notificationsMarkRead}
        </button>
      </div>
    </section>
  );
}

function AlertRows({
  busy,
  day,
  mark,
  notifications,
  now,
}: Omit<RowProps, 'notification'> & {
  notifications: readonly Notification[];
}): ReactNode {
  return (
    <ul className="records">
      {notifications.map((notification) => {
        const action = notificationAction(notification);

        const title = notificationTitle(notification, now);

        const read = notification.readAt !== null;

        return (
          <li className="records__item" key={notification.id}>
            <div className="records__row records__row--wrap">
              <div>
                <p className="records__title">{title}</p>
                <p className="records__text">
                  {notificationText(notification, day)}
                </p>
              </div>
              <div className="records__actions">
                <Link
                  aria-label={`${action.label}: ${title}`}
                  className="button"
                  href={action.href}
                >
                  {action.label}
                </Link>
                <button
                  aria-label={`${read ? MESSAGES.notificationsMarkUnread : MESSAGES.notificationsMarkReadShort}: ${title}`}
                  className="button"
                  disabled={busy}
                  onClick={() => mark(notification, !read)}
                  type="button"
                >
                  {read
                    ? MESSAGES.notificationsMarkUnread
                    : MESSAGES.notificationsMarkReadShort}
                </button>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

// The list with one alert replaced by its new read state.
function withChange(
  list: NotificationList,
  changed: Notification,
): NotificationList {
  const notifications = list.notifications.map((notification) =>
    notification.id === changed.id ? changed : notification,
  );

  return {
    notifications,
    unreadCount: notifications.filter((entry) => entry.readAt === null).length,
  };
}

export function NotificationsOverview(): ReactNode {
  const { account } = useSession();

  const day = useDay();

  const now = today();

  const { busy, error, setBusy, setError, setStatus, status } =
    useActionStatus();

  const { retry, setData, state } = useLoad(account.id, () =>
    listNotifications(account.id),
  );

  const list = state.status === 'ready' ? state.data : null;

  const sorted = [...(list?.notifications ?? [])].sort(byUrgency);

  const [first, ...others] = sorted.filter((entry) => entry.readAt === null);

  const seen = sorted.filter((entry) => entry.readAt !== null);

  const mark: Mark = (notification, read) => {
    setBusy(true);
    setError(null);
    setStatus('');

    void setNotificationRead(account.id, notification.id, read).then(
      (result) => {
        setBusy(false);

        if (result.ok && list) {
          setData(withChange(list, result.data));
          setStatus(
            read
              ? MESSAGES.notificationsMarked
              : MESSAGES.notificationsUnmarked,
          );

          return;
        }

        if (!result.ok && result.code === ErrorCodeEnum.NOT_FOUND) retry();

        if (!result.ok) setError(notificationFailure(result));
      },
    );
  };

  const rows = { busy, day, mark, now };

  return (
    <>
      <PageHeader
        description={MESSAGES.notificationsDescription}
        title={MESSAGES.areaNotifications}
      />
      <p className="form__status" role="status">
        {status}
      </p>
      <FormError message={error} />
      {state.status === 'ready' ? null : (
        <LoadPending
          failure={NotificationLoadFailure}
          onRetry={retry}
          state={state}
        />
      )}
      {list && list.unreadCount > 0 ? (
        <p>{unreadSentence(list.unreadCount)}</p>
      ) : null}
      {list?.notifications.length === 0 ? (
        <p className="notice" role="status">
          {MESSAGES.notificationsEmpty}
        </p>
      ) : null}
      {first ? <NextAlert notification={first} {...rows} /> : null}
      {others.length > 0 ? (
        <Panel title={MESSAGES.notificationsPendingTitle}>
          <AlertRows notifications={others} {...rows} />
        </Panel>
      ) : null}
      {seen.length > 0 ? (
        <Panel title={MESSAGES.notificationsReadTitle}>
          <AlertRows notifications={seen} {...rows} />
        </Panel>
      ) : null}
      {list ? (
        <p>
          <Link className="link" href={PagePathEnum.CALENDAR}>
            {MESSAGES.notificationsCalendarLink}
          </Link>
        </p>
      ) : null}
    </>
  );
}
