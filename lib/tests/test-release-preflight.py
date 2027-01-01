import importlib.util, tempfile, zipfile, stat, warnings
from pathlib import Path
spec=importlib.util.spec_from_file_location('preflight',Path(__file__).parent.parent/'release-preflight.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
with tempfile.TemporaryDirectory() as d:
    p=Path(d)/'fixture.zip'
    def reject(entries):
        with warnings.catch_warnings():
            warnings.simplefilter('ignore')
            with zipfile.ZipFile(p,'w') as z:
                for name in entries:z.writestr(name,'x')
        try:m.read_zip(p)
        except ValueError:return
        raise AssertionError(f'Accepted bad entries {entries}')
    for entries in [['../escape'],['/absolute'],['a\\b'],['a:b'],['a','A'],['a','a'],['a','a/b'],['.env.local'],['node_modules/a'],['key.pem'],['.git/config'],['dist/file'],['folder/']]:reject(entries)
    symlink=zipfile.ZipInfo('link');symlink.create_system=3;symlink.external_attr=(stat.S_IFLNK|0o777)<<16;reject([symlink])
    with zipfile.ZipFile(p,'w') as z:z.writestr('src/App.jsx','valid')
    assert m.read_zip(p)=={'src/App.jsx':b'valid'}
print('Release preflight: 14 unsafe ZIP fixtures rejected, valid fixture accepted.')
for path in [*m.MOVED,'extra.txt','lib/.github/workflows/example.yml']:
    try: m.check_updater_paths([path])
    except ValueError: pass
    else: raise AssertionError('Unexpected updater acceptance: '+path)
m.check_updater_paths(m.REQUIRED)
assert m.current_paths({'test.mjs':1,'test-funnel.mjs':2})=={'test.mjs':1,'lib/tests/test-funnel.mjs':2}
try: m.current_paths({'test-funnel.mjs':1,'lib/tests/test-funnel.mjs':2})
except ValueError: pass
else: raise AssertionError('Conflicting paths accepted')
print('ZIP updater: rejected legacy root tests, unknown and nested workflow paths. Relocation checks passed.')
