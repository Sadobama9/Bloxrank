#!/usr/bin/env python3
"""Read-only release integrity gate, plus optional extraction to a new directory.
Does not execute archive content, install dependencies, or authorize deployment.
"""
import argparse, hashlib, json, re, stat, sys, zipfile
from pathlib import Path

MAX_FILES=1000
MAX_BYTES=50*1024*1024
# Keep this list in sync with .github/workflows/bloxrank-zip-updater.yml.
MANAGED={'src','api','lib','public','assets','index.html','package.json',
         'package-lock.json','vite.config.js','vercel.json','README.md',
         'test.mjs','.gitignore','tsconfig.json','vite.config.ts'}
MOVED={n:'lib/tests/'+n for n in ('test-funnel.mjs','test-retention.mjs','test-dev-api.mjs','test-release-preflight.py')}
REQUIRED={'package.json','package-lock.json','index.html','vite.config.js','vercel.json','src/main.jsx','src/App.jsx','api/games.js','api/v5.js','lib/v5-ai.js','lib/db/schema-v5.5.sql','public/funnel-lab.html','public/retention-lab.html','test.mjs',*MOVED.values()}

def check_updater_paths(entries):
    for name in entries:
        parts=name.split('/')
        if parts[0] not in MANAGED or '.github' in parts:
            raise ValueError('Unexpected project path: '+name)

def current_paths(entries):
    # Compare the four relocated tests by their new names. No other moves allowed.
    mapped={MOVED.get(n,n):value for n,value in entries.items()}
    if len(mapped)!=len(entries):
        raise ValueError('Old and new test paths both present')
    return mapped

def sha(path):
    h=hashlib.sha256()
    with open(path,'rb') as f:
        for b in iter(lambda:f.read(65536),b''): h.update(b)
    return h.hexdigest()

def read_zip(path):
    if Path(path).stat().st_size>MAX_BYTES: raise ValueError('Archive too large')
    with zipfile.ZipFile(path) as z:
        infos=z.infolist()
        if not infos or len(infos)>MAX_FILES or sum(i.file_size for i in infos)>MAX_BYTES: raise ValueError('Archive size/file count limit')
        names=set(); out={}
        for i in infos:
            n=i.orig_filename; parts=n.rstrip('/').split('/')
            if i.is_dir() or any(not re.fullmatch(r'[A-Za-z0-9._-]+',p) or p in ('.','..') for p in parts): raise ValueError(f'Unsafe or unsupported archive entry: {n!r}')
            if n.casefold() in names: raise ValueError(f'Duplicate archive entry: {n!r}')
            names.add(n.casefold())
            if any(p.casefold() in {'node_modules','.git','.vercel','dist','__pycache__'} or p.casefold().startswith('.env') or p.casefold().endswith(('.pem','.key','.p12')) for p in parts): raise ValueError(f'Forbidden build/cache/secret path: {n!r}')
            kind=stat.S_IFMT(i.external_attr>>16)
            if kind not in (0,stat.S_IFREG) or i.flag_bits&1: raise ValueError(f'Non-regular or encrypted entry: {n!r}')
            out[n]=z.read(i)  # CRC checked by zipfile
        for n in out:
            p=n.split('/')
            if any('/'.join(p[:k]).casefold() in names for k in range(1,len(p))): raise ValueError('File/directory path collision')
        return out

def check(candidate,baseline,parent,expected_candidate=None):
    c,b,p=map(read_zip,(candidate,baseline,parent))
    hashes={k:sha(v) for k,v in [('candidate',candidate),('baseline',baseline),('parent',parent)]}
    if expected_candidate and hashes['candidate']!=expected_candidate: raise ValueError('Candidate SHA-256 mismatch')
    check_updater_paths(c)
    moved=sum(n in MOVED for n in p)
    p=current_paths(p)
    missing=(REQUIRED|set(current_paths(b))|set(p))-set(c)
    if missing: raise ValueError('Missing required or previous files: '+', '.join(sorted(missing)))
    protected={n for n in b if n.startswith(('api/','lib/db/')) or n in {'vercel.json','lib/v5-ai.js','lib/archive-db.js','lib/roblox-auth.js','lib/roblox-connection.js','lib/economy-lab.js','src/economy-lab.jsx'}}
    changed=[n for n in protected if b[n]!=c[n]]
    if changed: raise ValueError('Protected baseline files changed: '+', '.join(sorted(changed)))
    pkg=json.loads(c['package.json']); lock=json.loads(c['package-lock.json']); old=json.loads(b['package-lock.json'])
    if lock.get('version')!=pkg.get('version') or lock['packages'][''].get('version')!=pkg.get('version'): raise ValueError('Package/lockfile versions differ')
    for key in ('dependencies','devDependencies','optionalDependencies'):
        if pkg.get(key,{})!=lock['packages'][''].get(key,{}): raise ValueError('Package/lockfile declaration mismatch: '+key)
    if {k:v for k,v in lock['packages'].items() if k}!={k:v for k,v in old['packages'].items() if k}: raise ValueError('Locked dependency tree changed from verified release')
    version=pkg['version']; manifest=json.loads(c[f'lib/release-v{version}.json'])
    if manifest.get('version')!=version or manifest.get('parentSha256')!=hashes['parent'] or manifest.get('lastVerifiedSha256')!=hashes['baseline']: raise ValueError('Manifest parent/baseline lineage mismatch')
    return c,{'staticChecks':'passed','version':version,'hashes':hashes,'files':len(c),'parentFilesRetained':len(p),'parentFilesRelocated':moved,'parentFilesUnchanged':sum(c[n]==v for n,v in p.items()),'protectedFilesUnchanged':len(protected),'dependencyTree':'unchanged','updaterPaths':'passed','actualUpdater':'not executed by this tool','productionBuild':'not executed by this tool','deploymentApproved':False}

def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('candidate');ap.add_argument('baseline');ap.add_argument('parent');ap.add_argument('--sha256');ap.add_argument('--extract-to',type=Path);a=ap.parse_args()
    try:
        data,report=check(a.candidate,a.baseline,a.parent,a.sha256)
        if a.extract_to:
            a.extract_to.mkdir(parents=False,exist_ok=False)
            for n,content in data.items():
                target=a.extract_to/n;target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(content)
        print(json.dumps(report,indent=2));return 0
    except (OSError,ValueError,KeyError,TypeError,RuntimeError,zipfile.BadZipFile) as exc:
        print(json.dumps({'staticChecks':'failed','error':str(exc),'deploymentApproved':False}),file=sys.stderr);return 1
if __name__=='__main__':sys.exit(main())
