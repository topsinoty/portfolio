"""Tests of document consistency and evidence accounting. No OS behavior is simulated."""
from gate import assess
from matrix import R,matrix
from pathlib import Path
from tempfile import TemporaryDirectory
import hashlib,json,csv,unittest
class Checks(unittest.TestCase):
    def setUp(self):
        self.temp=TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root=Path(self.temp.name)
        self.ev=self.root/'sample.txt'
        self.ev.write_text('Synthetic data to test indexing only')
        self.path=self.root/'report.json'
        self.r=json.loads((R/'conformance/template.json').read_text())
    def evaluate(self):
        self.path.write_text(json.dumps(self.r))
        return assess(self.path)
    def fill(self):
        self.r.update(build='test',profile='test',reviewer='test')
        for k,r in self.r['records'].items():
            r.update(status='PASS',file=self.ev.name,sha256=hashlib.sha256(self.ev.read_bytes()).hexdigest())
    def test_requirements(self):
        with (R/'conformance/requirements.csv').open() as f:
            rows=list(csv.reader(f))[1:]
        self.assertEqual(rows,[[i,*r] for i,r in matrix().items()])
        self.assertEqual(set(self.r['records']),set(matrix()))
    def test_empty(self):
        self.assertIn('F01',self.evaluate())
    def test_missing(self):
        self.fill()
        self.assertEqual([],self.evaluate())
        del self.r['records']['K01']
        self.assertEqual(['K01'],self.evaluate())
    def test_status(self):
        self.fill()
        for state in ('SKIP','UNVERIFIED','FAIL'):
            self.r['records']['L01']['status']=state
            self.assertEqual(['L01'],self.evaluate())
    def test_tamper(self):
        self.fill()
        self.ev.write_text('changed')
        self.assertIn('I02',self.evaluate())
    def test_claims(self):
        self.fill()
        del self.r['records']['U01']
        self.r['claim']='desktop'
        self.assertEqual([],self.evaluate())
        self.r['claim']='cv'
        self.assertEqual(['U01'],self.evaluate())
    def test_isolated_model(self):
        core=json.loads((R/'dist/core.json').read_text())['shapes']
        all_shapes=json.loads((R/'dist/os.json').read_text())['shapes']
        self.assertEqual({k for k,s in core.items() if s['type']=='service'},
            {'os.'+x.lower()+'#'+x for x in ('Boot','Platform','Kernel','Process','Loader')})
        self.assertTrue(all(all_shapes[k]==v for k,v in core.items()))
if __name__=='__main__':unittest.main(verbosity=2)
