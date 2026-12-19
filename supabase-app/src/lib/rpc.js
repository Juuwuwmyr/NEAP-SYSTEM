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
        const suffix = context.fn ? ` (missing function: ${context.fn})` : '';
        return {
            code: 'NEAP_RPC_UNAVAILABLE',
            message: `This action needs a database update that has not been applied yet${suffix}.`,
            details,
            raw,
        };
    }

    return {
        code: 'NEAP_INTERNAL',
        message: (originalMessage || '').trim() || GENERIC_MESSAGE,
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
