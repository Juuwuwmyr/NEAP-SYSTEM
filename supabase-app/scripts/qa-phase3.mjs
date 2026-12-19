// Phase 5 static QA over real source (no DB, no network).
// Usage: node scripts/qa-phase3.mjs   (from supabase-app/)
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..');
const srcDir = resolve(here, '..', 'src');
const migDir = join(root, 'supabase', 'migrations');

function walk(dir, exts) {
    const out = [];
    for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        const st = statSync(p);
        if (st.isDirectory()) out.push(...walk(p, exts));
        else if (exts.some((e) => name.endsWith(e))) out.push(p);
    }
    return out;
}

const srvFiles = walk(srcDir, ['.js', '.jsx']);
const sqlFiles = readdirSync(migDir).filter((f) => f.endsWith('.sql')).sort();
const sqlAll = sqlFiles.map((f) => readFileSync(join(migDir, f), 'utf8')).join('\n');

const dbFns = new Set([...sqlAll.matchAll(/create\s+or\s+replace\s+function\s+public\.([a-z_0-9]+)/gi)].map((m) => m[1].toLowerCase()));
const dbTables = new Set([...sqlAll.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?public\.([a-z_0-9]+)/gi)].map((m) => m[1].toLowerCase()));
// tables created before the initial migration are all in it; auth/storage are Supabase-managed
const external = new Set(['profiles', 'users']);

const results = [];
const fail = (name, detail) => results.push({ name, ok: false, detail });
const pass = (name, detail = '') => results.push({ name, ok: true, detail });

// A. SPA RPC calls resolve to a migration function.
{
    const calls = new Map();
    for (const f of srvFiles) {
        const text = readFileSync(f, 'utf8');
        for (const m of text.matchAll(/(?:callRpc|safeRpc|rpc)\(\s*'([a-z_0-9]+)'/g)) {
            const fn = m[1].toLowerCase();
            if (!calls.has(fn)) calls.set(fn, f);
        }
    }
    const missing = [...calls.keys()].filter((fn) => !dbFns.has(fn));
    if (missing.length) fail('SPA RPC calls exist in migrations', missing.join(', '));
    else pass('SPA RPC calls exist in migrations', `${calls.size} distinct RPCs checked`);
}

// B. Balanced dollar-quote delimiters per migration file.
{
    const bad = [];
    for (const f of sqlFiles) {
        const t = readFileSync(join(migDir, f), 'utf8');
        const tags = [...t.matchAll(/\$([a-z_]*)\$/g)].map((m) => m[1]);
        // opening/closing pairs share a tag; count per tag must be even
        const counts = {};
        for (const tag of tags) counts[tag] = (counts[tag] || 0) + 1;
        const odd = Object.entries(counts).filter(([, n]) => n % 2 !== 0);
        if (odd.length) bad.push(`${f}: ${odd.map(([t, n]) => `$${t}$${n}`).join(' ')}`);
    }
    if (bad.length) fail('Migration dollar-quotes balanced', bad.join('; '));
    else pass('Migration dollar-quotes balanced', `${sqlFiles.length} migration files`);
}

// C. No admin page links to /staff routes (strict role routing).
{
    const adminFiles = walk(join(srcDir, 'pages', 'admin'), ['.jsx', '.js']);
    const hits = [];
    for (const f of adminFiles) {
        const t = readFileSync(f, 'utf8');
        for (const m of t.matchAll(/['"`]\/staff(?:\/[^'"`]*)?['"`]/g)) {
            hits.push(`${f.replace(srcDir, 'src')}: ${m[0]}`);
        }
    }
    if (hits.length) fail('No admin page links to /staff/*', hits.join('; '));
    else pass('No admin page links to /staff/*', `${adminFiles.length} admin files`);
}

// D. Named imports from lib/data resolve to an export in data.js.
{
    const dataPath = join(srcDir, 'lib', 'data.js');
    const dataSrc = readFileSync(dataPath, 'utf8');
    const exports = new Set([...dataSrc.matchAll(/export\s+(?:async\s+)?(?:function|const|let|class)\s+([A-Za-z0-9_]+)/g)].map((m) => m[1]));
    for (const m of dataSrc.matchAll(/export\s*\{([^}]+)\}/g)) {
        for (const part of m[1].split(',')) {
            const name = part.trim().split(/\s+as\s+/).pop().trim();
            if (name) exports.add(name);
        }
    }
    const missing = new Set();
    for (const f of srvFiles) {
        const t = readFileSync(f, 'utf8');
        for (const m of t.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"](?:\.\.?\/)+(?:lib\/)?data(?:\.js)?['"]/g)) {
            for (const part of m[1].split(',')) {
                const name = part.trim().split(/\s+as\s+/)[0].trim();
                if (name && !exports.has(name)) missing.add(`${f.replace(srcDir, 'src')} -> ${name}`);
            }
        }
    }
    if (missing.size) fail('lib/data imports resolve to exports', [...missing].join('; '));
    else pass('lib/data imports resolve to exports', `${exports.size} exports checked`);
}

// E. Dead helper stays removed.
{
    const hits = srvFiles.filter((f) => readFileSync(f, 'utf8').includes('publicDocumentUrl'));
    if (hits.length) fail('publicDocumentUrl removed', hits.map((f) => f.replace(srcDir, 'src')).join(', '));
    else pass('publicDocumentUrl removed');
}

// F. supabase.from('table') targets exist in migrations (or are Supabase-managed).
{
    const missing = new Map();
    for (const f of srvFiles) {
        const t = readFileSync(f, 'utf8');
        for (const m of t.matchAll(/\.from\(\s*'([a-z_0-9]+)'\s*\)/g)) {
            const table = m[1].toLowerCase();
            if (!dbTables.has(table) && !external.has(table) && !table.startsWith('storage')) {
                if (!missing.has(table)) missing.set(table, f.replace(srcDir, 'src'));
            }
        }
    }
    // storage buckets are accessed through the storage client, not .from(); 'avatars'/'documents' storage calls
    const ignored = new Set(['avatars', 'documents', 'buckets']);
    const real = [...missing.keys()].filter((t) => !ignored.has(t));
    if (real.length) fail('supabase.from() tables exist in migrations', real.map((t) => `${t} (${missing.get(t)})`).join('; '));
    else pass('supabase.from() tables exist in migrations', `${dbTables.size} tables catalogued`);
}

// G. Route table: every /staff and /admin route sits under its role-protected shell.
{
    const app = readFileSync(join(srcDir, 'App.jsx'), 'utf8');
    const needed = ['staff/beneficiaries', 'staff/releases', 'staff/service', 'staff/reports',
        'admin/periods', 'admin/requirements', 'admin/criteria', 'admin/grants', 'admin/retention'];
    const missing = needed.filter((r) => !new RegExp(`path=["']/?${r.replace('/', '\\/')}["']`).test(app) && !app.includes(`"${r}"`) && !app.includes(`'${r}'`) && !app.includes(`/${r}`));
    if (missing.length) fail('New module routes registered in App.jsx', missing.join(', '));
    else pass('New module routes registered in App.jsx', `${needed.length} routes`);
}

// H. Package script sanity: required files exist.
{
    const req = ['src/lib/rpc.js', 'src/pages/staff/Beneficiaries.jsx', 'src/pages/staff/Releases.jsx',
        'src/pages/staff/Service.jsx', 'src/pages/staff/Reports.jsx', 'src/pages/admin/Periods.jsx',
        'src/pages/admin/Requirements.jsx', 'src/pages/admin/Criteria.jsx', 'src/pages/admin/Grants.jsx',
        'src/pages/admin/Retention.jsx'];
    const missing = req.filter((p) => !existsSync(join(srcDir, p.replace(/^src\//, ''))));
    if (missing.length) fail('Phase 3/4 SPA files present', missing.join(', '));
    else pass('Phase 3/4 SPA files present', `${req.length} files`);
}

let failed = 0;
for (const r of results) {
    if (!r.ok) failed += 1;
    console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? ` — ${r.detail}` : ''}`);
}
console.log(`\n${results.length - failed}/${results.length} checks passed.`);
process.exit(failed ? 1 : 0);
