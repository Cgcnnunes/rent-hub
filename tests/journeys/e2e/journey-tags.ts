/** Marks the journeys that only one runtime can follow; the Playwright config selects by them. */
export const JourneyTagEnum = {
  // The Worker has no file storage or malware scanner yet, so it refuses every file.
  UPLOADS_OFF: '@uploads-off',
  // The Node server keeps files in a local directory and has a stand-in malware scanner.
  UPLOADS_ON: '@uploads-on',
} as const;
