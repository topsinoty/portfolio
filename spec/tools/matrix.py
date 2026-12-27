"""Generate a traceable acceptance matrix and an explicitly unverified evidence template."""
import json,re,csv
from pathlib import Path
R=Path(__file__).resolve().parents[1]
def matrix():
    rules={}
    for f in [*sorted((R/'docs').glob('*.md')),R/'SERVICES.md',R/'DEPLOYMENT.md']:
        for line in f.read_text().splitlines():
            if not re.match(r'^\| [A-Z][0-9]+ ',line):continue
            i,rule,test=[x.strip() for x in line.strip('|').split('|')]
            if i in rules or 'MUST' not in rule or not test:raise ValueError(i)
            rules[i]=[str(f.relative_to(R)),rule,test]
    return rules
if __name__=='__main__':
    rows=matrix()
    with (R/'conformance/requirements.csv').open('w',newline='') as f:
        out=csv.writer(f);out.writerow(['id','source','rule','acceptance'])
        for i,row in rows.items():out.writerow([i,*row])
    rec={i:dict(status='UNVERIFIED',file='',sha256='') for i in rows}
    (R/'conformance/template.json').write_text(json.dumps(dict(release='0.4.0',build='',profile='',reviewer='',claim='core',services=[],records=rec),indent=2)+'\n')
    print(len(rows), 'total;',sum(x[0].startswith('docs') for x in rows.values()),'core')
