"""Verify evidence coverage and local digests. A positive result still requires human review."""
import json,sys,hashlib,hmac
from pathlib import Path
from matrix import matrix
def unique(pairs):
    if len(dict(pairs))!=len(pairs):raise ValueError('duplicate key')
    return dict(pairs)
def assess(path):
    report=json.loads(path.read_text(),object_pairs_hook=unique)
    rules=matrix()
    ids=set(rules)
    core={k for k,v in rules.items() if v[0].startswith('docs/')}
    svc={k for k in ids if k.startswith('S')}
    if report['release']!='0.4.0' or report['claim'] not in ['core','desktop','cv']:raise ValueError('release or claim')
    optional=report['services']
    if not isinstance(optional,list) or set(optional)-svc:raise ValueError('invalid service checks')
    if not isinstance(report['records'],dict) or set(report['records'])-ids:raise ValueError('invalid records')
    wanted=core|set(optional)
    for group in [{'S02','S03'},{'S06','S07','S08'}]:
        if wanted & group: wanted |= group
    if report['claim']=='desktop':wanted={k for k in ids if not k.startswith('U')}
    if report['claim']=='cv':wanted=ids
    failures=[]
    for k in ('build','profile','reviewer'):
        if not isinstance(report[k],str) or not report[k].strip():failures.append(k)
    for k in sorted(wanted):
        row=report['records'].get(k,{})
        if row.get('status')!='PASS':
            failures.append(k);continue
        rel=Path(row['file'])
        file=(path.parent/rel).resolve()
        if (rel.is_absolute() or not file.is_relative_to(path.parent.resolve()) or
            not file.is_file() or file.stat().st_size==0 or file==path.resolve() or
            not hmac.compare_digest(hashlib.sha256(file.read_bytes()).hexdigest(),row['sha256'])):
            failures.append(k)
    return failures
if __name__=='__main__':
    try:errors=assess(Path(sys.argv[1]))
    except (OSError,ValueError,TypeError,KeyError,AttributeError,IndexError) as e:
        print('INVALID',e);sys.exit(2)
    if errors:print('INCOMPLETE',', '.join(errors));sys.exit(1)
    print('Evidence files verified. Review required before a conformance claim.')
