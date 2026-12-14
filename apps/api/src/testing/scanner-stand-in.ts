import { HttpHeaderEnum, HttpStatusEnum } from '@rent-hub/contracts';
import { Response as WorkerResponse } from 'miniflare';
import type { Request as WorkerRequest } from 'miniflare';

import { CLEAN_VERDICT, INFECTED_VERDICT } from '../application/index.ts';
import { WorkerSettingEnum } from '../infrastructure/cloudflare/index.ts';

import { createTestServiceAccount } from './google-service-account.ts';

/** An address that exists nowhere; local workerd sends what goes there to the stand-in. */
export const STAND_IN_SCANNER_URL = 'https://scanner.example.test';

/** The only file the stand-in reports as infected. */
export const STAND_IN_INFECTED_CONTENT = '%PDF-1.7\ninfected';

// Where the Worker signs in to Google, as in infrastructure/cloudflare/google-identity.ts.
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

const SCAN_URL = `${STAND_IN_SCANNER_URL}/scan`;

const ASSERTION_FIELD = 'assertion';

const TOKEN_PREFIX = 'token-for-';

const BEARER_PREFIX = 'Bearer ';

export interface ScannerStandIn {
  /** Answers every request the Worker sends out, instead of the internet. */
  outbound(request: WorkerRequest): Promise<WorkerResponse>;

  /** The settings that turn the scanner on in the Worker; a bucket and its limit are separate. */
  settings: Readonly<Record<string, string>>;
}

/**
 * Google's sign-in and the malware scanner service, as a Worker in local workerd reaches them. The
 * sign-in checks the signature of the request and gives a token for the service it names, and the
 * scanner refuses any other token, so the Worker's own code does both steps as when deployed. It is
 * not a malware scanner: every file is clean except the one above.
 */
export function createScannerStandIn(): ScannerStandIn {
  const account = createTestServiceAccount();

  return {
    async outbound(request) {
      if (request.url === TOKEN_URL) {
        const form = new URLSearchParams(await request.text());

        const { target_audience: audience } = account.verify(form.get(ASSERTION_FIELD) ?? '');

        return WorkerResponse.json({ id_token: `${TOKEN_PREFIX}${String(audience)}` });
      }

      if (
        request.url !== SCAN_URL ||
        request.headers.get(HttpHeaderEnum.AUTHORIZATION) !==
          `${BEARER_PREFIX}${TOKEN_PREFIX}${STAND_IN_SCANNER_URL}`
      ) {
        return new WorkerResponse(null, { status: HttpStatusEnum.FORBIDDEN });
      }

      const infected = (await request.text()) === STAND_IN_INFECTED_CONTENT;

      return WorkerResponse.json({ verdict: infected ? INFECTED_VERDICT : CLEAN_VERDICT });
    },

    settings: {
      [WorkerSettingEnum.SCANNER_KEY]: account.key,
      [WorkerSettingEnum.SCANNER_URL]: STAND_IN_SCANNER_URL,
    },
  };
}
