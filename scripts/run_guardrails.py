"""Runs supabase/tests/rls_guardrails.sql against the linked Supabase project (READ-ONLY) and reports violations.

Run from the repo root:   python scripts/run_guardrails.py
Needs: Supabase CLI installed, logged in (`supabase login`) and linked to the project.

Each block of the SQL file returns the VIOLATIONS it finds; the expected result is 0 rows.
Rows labelled 'aviso' are informational (they do not fail the run).
Exit code: 0 = clean, 1 = violations found, 2 = could not run (CLI/login problem).
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SQL_FILE = os.path.join(ROOT, 'supabase', 'tests', 'rls_guardrails.sql')

exe = shutil.which('supabase')
if not exe:
    print('Supabase CLI nao encontrada no PATH (instale: npm i -g supabase).')
    sys.exit(2)

dec = json.JSONDecoder()
tmp = tempfile.mkdtemp()


def run(sql, n):
    fp = os.path.join(tmp, f'q{n}.sql')
    with open(fp, 'w', encoding='utf-8') as fh:
        fh.write(sql + ';\n')
    p = subprocess.run([exe, 'db', 'query', '--remote', '--read-only', '-f', fp, '-o', 'json'],
                       capture_output=True, text=True, encoding='utf-8', errors='replace', cwd=ROOT)
    text = p.stdout + p.stderr
    # CLI antigo: {"rows": [...]}. CLI novo: lista pura [...] precedida da linha "Target: project ...".
    for m in re.finditer(r'[\{\[]', text):
        try:
            obj, _ = dec.raw_decode(text[m.start():])
        except Exception:
            continue
        if isinstance(obj, dict) and 'rows' in obj:
            return obj['rows'], None
        if isinstance(obj, list):
            return obj, None
    return None, text[:300].replace('\n', ' ')


src = open(SQL_FILE, encoding='utf-8').read()
blocks = []
for chunk in re.split(r';\s*\n', src):
    body = '\n'.join(l for l in chunk.split('\n') if not l.strip().startswith('--')).strip()
    if body:
        blocks.append(body)

violations = 0
failed_to_run = 0
for i, body in enumerate(blocks, 1):
    tag = re.search(r"'([a-z_]+)'\s+as\s+(violacao|aviso)", body)
    name = tag.group(1) if tag else f'bloco {i}'
    is_warning = bool(tag and tag.group(2) == 'aviso')
    rows, err = run(body, i)
    if rows is None:
        failed_to_run += 1
        print(f'  ?? {name.ljust(36)} nao executou: {err}')
        continue
    if not rows:
        print(f'  OK {name.ljust(36)} 0 linhas')
    elif is_warning:
        print(f'  -- {name.ljust(36)} {len(rows)} aviso(s) (informativo)')
    else:
        violations += len(rows)
        print(f'  !! {name.ljust(36)} {len(rows)} VIOLACAO(OES): ' + json.dumps(rows, ensure_ascii=False)[:300])

print()
if failed_to_run:
    print(f'{failed_to_run} bloco(s) nao executaram: confira `supabase login` e `supabase link`.')
    sys.exit(2)
print('GUARDRAILS LIMPOS' if not violations else f'{violations} violacao(oes) encontrada(s): veja acima')
sys.exit(1 if violations else 0)
