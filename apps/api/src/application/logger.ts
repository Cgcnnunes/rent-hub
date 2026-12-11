/** Extra values logged with an event. Never put secrets, personal data, or record contents here. */
export type LogFields = Readonly<
  Record<string, number | string | readonly string[]>
>;

export interface Logger {
  info(event: string, fields?: LogFields): void;

  error(event: string, fields?: LogFields): void;
}
