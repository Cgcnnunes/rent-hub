'use client';

import { ROOM_NAME_MAXIMUM_LENGTH } from '@rent-hub/contracts';
import type { Room } from '@rent-hub/contracts';
import { LOCALE, MESSAGES } from '@rent-hub/localization';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';

import { ConfirmDialog } from '../../_components/confirm-dialog';
import { FormError } from '../../_components/fields';
import { Panel } from '../../_components/page-header';
import type { ApiResult } from '../../_lib/api';
import {
  createRoom,
  deleteRoom,
  renameRoom,
  setRoomArchived,
} from '../../_lib/portfolio-api';

import { TextField, portfolioFailure } from './portfolio-shared';

interface Renaming {
  name: string;
  roomId: string;
}

function byName(first: Room, second: Room): number {
  return first.name.localeCompare(second.name, LOCALE);
}

export function RoomsPanel({
  accountId,
  announce,
  canEdit,
  onRooms,
  propertyId,
  rooms,
}: {
  accountId: string;
  announce: (message: string) => void;
  canEdit: boolean;
  onRooms: (rooms: Room[]) => void;
  propertyId: string;
  rooms: Room[];
}): ReactNode {
  const [newName, setNewName] = useState('');

  const [renaming, setRenaming] = useState<Renaming | null>(null);

  const [removing, setRemoving] = useState<Room | null>(null);

  const [error, setError] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);

  const stop = (): void => {
    setRenaming(null);

    setRemoving(null);

    setError(null);
  };

  const replace = (room: Room): void => {
    onRooms(
      [...rooms.filter((other) => other.id !== room.id), room].sort(byName),
    );
  };

  const run = <Data,>(
    request: Promise<ApiResult<Data>>,
    done: (data: Data) => void,
  ): void => {
    setBusy(true);

    setError(null);

    void request.then((result) => {
      setBusy(false);

      if (!result.ok) {
        setError(portfolioFailure(result));

        return;
      }

      done(result.data);

      announce(MESSAGES.portfolioSavedRoom);
    });
  };

  const add = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();

    const name = newName.trim();

    if (name.length === 0) {
      setError(MESSAGES.portfolioRequired);

      return;
    }

    stop();

    run(createRoom(accountId, propertyId, name), (room) => {
      replace(room);

      setNewName('');
    });
  };

  const rename = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();

    if (!renaming) return;

    const name = renaming.name.trim();

    if (name.length === 0) {
      setError(MESSAGES.portfolioRequired);

      return;
    }

    run(renameRoom(accountId, propertyId, renaming.roomId, name), (room) => {
      replace(room);

      setRenaming(null);
    });
  };

  const archive = (room: Room): void => {
    stop();

    run(
      setRoomArchived(accountId, propertyId, room.id, room.archivedAt === null),
      replace,
    );
  };

  const remove = (): void => {
    if (!removing) return;

    run(deleteRoom(accountId, propertyId, removing.id), () => {
      onRooms(rooms.filter((other) => other.id !== removing.id));

      setRemoving(null);
    });
  };

  const isListError = error !== null && !renaming && !removing;

  return (
    <Panel
      description={MESSAGES.portfolioRoomsDescription}
      title={MESSAGES.portfolioRoomsTitle}
    >
      {rooms.length === 0 ? (
        <p className="notice">{MESSAGES.portfolioNoRooms}</p>
      ) : (
        <ul className="people">
          {rooms.map((room) => (
            <li className="people__item" key={room.id}>
              <div className="people__head">
                <span className="people__name">{room.name}</span>
                {room.archivedAt !== null ? (
                  <span className="badge">{MESSAGES.portfolioArchived}</span>
                ) : null}
              </div>
              {renaming?.roomId === room.id ? (
                <form className="form" noValidate onSubmit={rename}>
                  <FormError message={error} />
                  <TextField
                    help={MESSAGES.portfolioRoomNameHelp}
                    label={MESSAGES.portfolioRoomNameLabel}
                    maxLength={ROOM_NAME_MAXIMUM_LENGTH}
                    onChange={(name) => setRenaming({ name, roomId: room.id })}
                    value={renaming.name}
                  />
                  <div className="form__actions">
                    <button
                      className="button button--primary"
                      disabled={busy}
                      type="submit"
                    >
                      {MESSAGES.save}
                    </button>
                    <button
                      className="button"
                      disabled={busy}
                      onClick={stop}
                      type="button"
                    >
                      {MESSAGES.cancel}
                    </button>
                  </div>
                </form>
              ) : null}
              {canEdit && renaming?.roomId !== room.id ? (
                <div className="form__actions">
                  {room.archivedAt === null ? (
                    <button
                      aria-label={`${MESSAGES.portfolioRename}: ${room.name}`}
                      className="button"
                      disabled={busy}
                      onClick={() => {
                        stop();

                        setRenaming({ name: room.name, roomId: room.id });
                      }}
                      type="button"
                    >
                      {MESSAGES.portfolioRename}
                    </button>
                  ) : null}
                  <button
                    aria-label={`${room.archivedAt === null ? MESSAGES.portfolioRoomArchive : MESSAGES.portfolioRoomUnarchive}: ${room.name}`}
                    className="button"
                    disabled={busy}
                    onClick={() => archive(room)}
                    type="button"
                  >
                    {room.archivedAt === null
                      ? MESSAGES.portfolioRoomArchive
                      : MESSAGES.portfolioRoomUnarchive}
                  </button>
                  {room.archivedAt === null ? (
                    <button
                      aria-label={`${MESSAGES.portfolioRoomDelete}: ${room.name}`}
                      className="button button--danger"
                      disabled={busy}
                      onClick={() => {
                        stop();

                        setRemoving(room);
                      }}
                      type="button"
                    >
                      {MESSAGES.portfolioRoomDelete}
                    </button>
                  ) : null}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {canEdit ? (
        <form className="form" noValidate onSubmit={add}>
          <FormError message={isListError ? error : null} />
          <TextField
            help={MESSAGES.portfolioRoomNameHelp}
            label={MESSAGES.portfolioRoomNameLabel}
            maxLength={ROOM_NAME_MAXIMUM_LENGTH}
            onChange={setNewName}
            value={newName}
          />
          <div className="form__actions">
            <button className="button" disabled={busy} type="submit">
              {MESSAGES.portfolioAddRoom}
            </button>
          </div>
        </form>
      ) : null}
      <ConfirmDialog
        busy={busy}
        confirmLabel={MESSAGES.portfolioRoomDeleteTitle}
        description={`${removing?.name ?? ''} ${MESSAGES.portfolioRoomDeleteConfirm}`}
        error={removing ? error : null}
        onCancel={stop}
        onConfirm={remove}
        open={removing !== null}
        title={MESSAGES.portfolioRoomDeleteTitle}
      />
    </Panel>
  );
}
