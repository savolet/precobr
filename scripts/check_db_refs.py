"""Cross-checks the code against the REAL database (read-only, needs the Supabase CLI logged in and linked).
Run from the repo root:  python scripts/check_db_refs.py
Reports .from() tables, .rpc() functions and literal .select() columns that do not exist. Exit code 1 if any.
"""
import re, glob, subprocess, shutil, json, os, tempfile

BS = chr(92)
tables, rpcs, where = set(), set(), {}
# the manual pages only DESCRIBE code (their snippets are text), so they are not real queries
files = [f for f in glob.glob('src/**/*.ts*', recursive=True) + glob.glob('supabase/functions/*/*.ts') if 'manual-' not in f.replace(BS, '/')]
for f in files:
    t = open(f, encoding='utf-8', errors='ignore').read()
    fn = f.replace(BS, '/')
    for m in re.finditer(r"\.from\(\s*['\"]([a-z_0-9]+)['\"]\s*\)", t):
        tables.add(m.group(1)); where.setdefault(('t', m.group(1)), set()).add(fn)
    for m in re.finditer(r"\.rpc\(\s*['\"]([a-z_0-9]+)['\"]", t):
        rpcs.add(m.group(1)); where.setdefault(('r', m.group(1)), set()).add(fn)

exe = shutil.which('supabase')
dec = json.JSONDecoder()
d = tempfile.mkdtemp()


def q(sql):
    fp = os.path.join(d, 'q.sql')
    open(fp, 'w', encoding='utf-8').write(sql + ';\n')
    p = subprocess.run([exe, 'db', 'query', '--remote', '--read-only', '-f', fp, '-o', 'json'],
                       capture_output=True, text=True, encoding='utf-8', errors='replace')
    t = p.stdout + p.stderr
    for m in re.finditer(r'\{', t):
        try:
            o, _ = dec.raw_decode(t[m.start():])
            if isinstance(o, dict) and 'rows' in o:
                return o['rows']
        except Exception:
            pass
    return None


have_t = {r['n'] for r in q("select table_name n from information_schema.tables where table_schema='public' union select viewname from pg_views where schemaname='public' union select matviewname from pg_matviews where schemaname='public'")}
have_r = {r['n'] for r in q("select proname n from pg_proc where pronamespace='public'::regnamespace")}
print('tabelas referenciadas:', len(tables), '| rpcs referenciadas:', len(rpcs))
bad = False
for t in sorted(tables - have_t):
    bad = True; print('TABELA INEXISTENTE:', t, '->', sorted(where[('t', t)]))
for r in sorted(rpcs - have_r):
    bad = True; print('RPC INEXISTENTE:', r, '->', sorted(where[('r', r)]))
print('tudo existe' if not bad else '')

# ---- columns -------------------------------------------------------------------------------------------------------
cols = {}
for r in q("select table_name t, column_name c from information_schema.columns where table_schema='public'"):
    cols.setdefault(r['t'], set()).add(r['c'])

FROM = re.compile(r"\.from\(\s*['\"]([a-z_0-9]+)['\"]\s*\)")
SEL = re.compile(r"\.select\(\s*(?:\n\s*)?(['\"`])(.*?)\1", re.S)


def top_level_columns(sel):
    out, depth, cur = [], 0, ''
    for ch in sel:
        if ch == '(':
            depth += 1
        elif ch == ')':
            depth -= 1
        if ch == ',' and depth == 0:
            out.append(cur.strip()); cur = ''
        else:
            cur += ch
    out.append(cur.strip())
    return out


col_problems = set()
for f in files:
    t = open(f, encoding='utf-8', errors='ignore').read()
    for m in FROM.finditer(t):
        tbl = m.group(1)
        if tbl not in cols:
            continue
        s = SEL.search(t[m.end(): m.end() + 400])
        if not s:
            continue
        for c in top_level_columns(s.group(2)):
            c = c.strip()
            if not c or c == '*' or '(' in c or '!' in c or ':' in c.replace('::', ''):
                continue
            c = c.split('::')[0].strip()
            if c and c not in cols[tbl]:
                col_problems.add((f.replace(BS, '/'), tbl, c))
for p in sorted(col_problems):
    print('COLUNA INEXISTENTE:', p[1] + '.' + p[2], '<-', p[0])
print(len(col_problems), 'coluna(s) inexistente(s)')
import sys
sys.exit(1 if (bad or col_problems) else 0)
