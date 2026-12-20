/**
 * RPC error model + thin call helper for the NEAP SPA.
 *
 * Server RPCs raise errors with a `NEAP_<CODE>:` message prefix and an
 * optional JSON `details` string (see docs/phase3-technical-architecture.md
 * §4.2). This module is pure (no UI imports) and does not define RPC names —
 * callers pass the function name and arguments.
 *
 * API:
 *   parseRpcError(error, context?) -> { code, message, details, raw }
 *     - Parses the `NEAP_<code>` prefix (default `NEAP_INTERNAL`), strips it
 *       from the returned human message, and JSON-parses `details` when it is
 *       a string. Tolerates plain JS `Error`s and PostgREST
 *       `{ code, message, details, hint }` shapes. Missing RPCs (PostgREST
 *       `PGRST202` / `42883`, i.e. a migration has not been applied yet) map
 *       to `NEAP_RPC_UNAVAILABLE`. `context.fn` is only used to make that
 *       message friendlier.
 *
 *   callRpc(fn, args?) -> Promise<data>
 *     - Calls `supabase.rpc(fn, args)` and resolves with the RPC's `data`.
 *     - Rejects with a `NeapError` (`code`, `message`, `details`, `raw`) on
 *       any error; check `error.code === 'NEAP_RPC_UNAVAILABLE'` to detect a
 *       not-yet-applied migration.
 *
 *   class NeapError extends Error { code, details, raw }
 */
import { supabase } from './supabase';

const NEAP_PREFIX = /^\s*NEAP_([A-Z0-9_]+)\s*:\s*([\s\S]*)$/;
const RPC_UNAVAILABLE_POSTGREST_CODES = new Set(['PGRST202', '42883']);
const GENERIC_MESSAGE = 'Something went wrong.';

// Plain-language replacements for database/system failures. Raw server
// diagnostics (table names, column names, function names, SQL hints) are never
// shown in the interface — they stay on the `.raw` property for debugging.
const SYSTEM_ERROR_MESSAGES = {
    '42501': 'Your account is not allowed to perform this action.',
    '42P01': 'This action needs a database update that has not been applied yet.',
    '42883': 'This action needs a database update that has not been applied yet.',
    PGRST202: 'This action needs a database update that has not been applied yet.',
    PGRST205: 'This action needs a database update that has not been applied yet.',
    PGRST204: 'This action needs a database update that has not been applied yet.',
    PGRST116: 'This record could not be found. Refresh the page and try again.',
    '23505': 'A record with these details already exists. Refresh the page and try again.',
    '23503': 'This record is still linked to other records and cannot be changed right now.',
    '23502': 'Some required details are missing. Please review the form and try again.',
    '22P02': 'Some of the details could not be understood. Please review them and try again.',
    '57014': 'The request took too long. Please try again.',
    '58000': 'The service is temporarily unavailable. Please try again later.',
    '08000': 'The connection to the server failed. Check your internet connection and try again.',
    '08003': 'The connection to the server failed. Check your internet connection and try again.',
    '08006': 'The connection to the server failed. Check your internet connection and try again.',
    '53300': 'The service is busy right now. Please try again in a moment.',
    '40001': 'This record changed in the meantime. Refresh the page and try again.',
    '40P01': 'This record changed in the meantime. Refresh the page and try again.',
};

const NETWORK_MESSAGE_PATTERN = /(failed to fetch|networkerror|network request failed|load failed|fetch failed|timed? ?out|aborted)/i;

function friendlySystemMessage(codeText, rawMessage) {
    if (SYSTEM_ERROR_MESSAGES[codeText]) return SYSTEM_ERROR_MESSAGES[codeText];
    if (NETWORK_MESSAGE_PATTERN.test(rawMessage ?? '')) {
        return 'The connection to the server failed. Check your internet connection and try again.';
    }
    return GENERIC_MESSAGE;
}

export class NeapError extends Error {
    constructor(message, { code = 'NEAP_INTERNAL', details = null, raw = null } = {}) {
        super(message || GENERIC_MESSAGE);
        this.name = 'NeapError';
        this.code = code;
        this.details = details;
        this.raw = raw;
    }
}

function parseDetails(value) {
    if (value === undefined || value === null || value === '') return null;
    if (typeof value !== 'string') return value;
    const trimmed = value.trim();
    if (!trimmed) return null;
    try {
        return JSON.parse(trimmed);
    } catch {
        // Not JSON — keep the raw string so callers still see the detail.
        return trimmed;
    }
}

/**
 * Normalise any Supabase/PostgREST/JS error into `{ code, message, details, raw }`.
 */
export function parseRpcError(error, context = {}) {
    const raw = error ?? null;
    if (!error) {
        return { code: 'NEAP_INTERNAL', message: GENERIC_MESSAGE, details: null, raw };
    }
    if (error instanceof NeapError) {
        return {
            code: error.code,
            message: error.message,
            details: error.details ?? null,
            raw: error.raw ?? error,
        };
    }

    const isString = typeof error === 'string';
    const originalMessage = isString ? error : (error.message ?? '');
    const postgrestCode = typeof error === 'object' && !isString ? error.code : undefined;
    const details = typeof error === 'object' && !isString ? parseDetails(error.details) : null;

    const prefixed = typeof originalMessage === 'string' ? originalMessage.match(NEAP_PREFIX) : null;
    if (prefixed) {
        return {
            code: `NEAP_${prefixed[1].toUpperCase()}`,
            message: prefixed[2].trim() || GENERIC_MESSAGE,
            details,
            raw,
        };
    }

    const codeText = postgrestCode === undefined || postgrestCode === null ? '' : String(postgrestCode);
    const rpcUnavailable =
        RPC_UNAVAILABLE_POSTGREST_CODES.has(codeText) ||
        /could not find the function/i.test(originalMessage ?? '');
    if (rpcUnavailable) {
        return {
            code: 'NEAP_RPC_UNAVAILABLE',
            message: 'This action needs a database update that has not been applied yet.',
            details,
            raw,
        };
    }

    // Database functions raise plain-language messages (SQLSTATE P0001). Any
    // other failure is a system diagnostic — never echo it to the interface.
    const authored = codeText === 'P0001' && originalMessage && !NETWORK_MESSAGE_PATTERN.test(originalMessage);
    return {
        code: 'NEAP_INTERNAL',
        message: authored ? originalMessage.trim() : friendlySystemMessage(codeText, originalMessage),
        details,
        raw,
    };
}

/**
 * Call a Postgres RPC and return its `data`, throwing a `NeapError` on failure.
 */
export async function callRpc(fn, args = {}) {
    if (!fn || typeof fn !== 'string') {
        throw new NeapError('Missing RPC name.', { code: 'NEAP_INTERNAL' });
    }
    if (!supabase) {
        throw new NeapError('Supabase is not configured in this build.', { code: 'NEAP_RPC_UNAVAILABLE' });
    }

    let result;
    try {
        result = await supabase.rpc(fn, args ?? {});
    } catch (thrown) {
        const parsed = parseRpcError(thrown, { fn });
        throw new NeapError(parsed.message, parsed);
    }

    const { data, error } = result ?? {};
    if (error) {
        const parsed = parseRpcError(error, { fn });
        throw new NeapError(parsed.message, parsed);
    }
    return data;
}
