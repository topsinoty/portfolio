from pathlib import Path
import json,sys
root=Path(__file__).resolve().parents[1]
core='--core' in sys.argv
sh=json.loads((root/('dist/core.json' if core else 'dist/os.json')).read_text())['shapes']
out=['# Interface reference','', 'Generated from the Smithy model. A question mark marks optional members. An empty structure is shown as {}.','']
def fields(s):
    if s=='smithy.api#Unit':return '{}'
    return ', '.join(k+('' if 'smithy.api#required' in v.get('traits',{}) else '?')+' '+v['target'].split('#')[1] for k,v in sh[s]['members'].items()) or '{}'
for key,s in sh.items():
    if s['type']!='service':continue
    out.extend(['## '+key+' · '+s['version'],'',s['traits']['smithy.api#documentation'],'',
                '| Operation | Input | Output | Guarantee |','|---|---|---|---|'])
    for o in s['operations']:
        v=sh[o['target']]
        out.append('| '+' | '.join([o['target'].split('#')[1],fields(v['input']['target']),fields(v['output']['target']),v['traits']['smithy.api#documentation']])+' |')
    out+=['','Declared errors — '+(', '.join(x['target'].split('#')[1] for x in s['errors']) if s.get('errors') else ('NoSample' if key.startswith('demo.') else 'no modeled errors'))+'.','']
out+=['## Shared shapes','','| Name | Definition |','|---|---|']
for key,s in sh.items():
    if not key.startswith('os.types#'):continue
    t=s['type']
    if t=='structure':t=fields(key)
    elif t=='list':t+=' of '+s['member']['target'].split('#')[1]
    elif t=='enum':t=', '.join(s['members'])
    elif s.get('traits'):t+=' '+', '.join(a+' '+str(b) for k,v in s['traits'].items() if isinstance(v,dict) for a,b in v.items())
    out.append('| '+key.split('#')[1]+' | '+t+' |')
(root/('CORE-API.md' if core else 'REFERENCE.md')).write_text('\n'.join(out)+'\n')
