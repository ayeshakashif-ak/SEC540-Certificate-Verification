"""Exercise CLI password handling, resumed signing, directory checks and journal validation."""
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import tempfile
import time
from urllib.request import urlopen, Request

with tempfile.TemporaryDirectory() as temp:
    os.environ['SEC540_HOME'] = temp
    password = secrets.token_urlsafe(24)
    def issuer(*commands, success=True):
        result = subprocess.run(['node','scripts/issuer.js'], input='\n'.join(commands)+'\n',
                                capture_output=True, text=True, timeout=25)
        assert password not in result.stdout + result.stderr
        assert (result.returncode == 0) == success, result.stderr
        assert 'Command failed' not in result.stderr, result.stderr
        return result.stdout

    command = ['node', 'scripts/lab.js', '--chain-only']
    lab = subprocess.Popen(command)
    try:
        for _ in range(100):
            assert lab.poll() is None
            try:
                req = Request('http://127.0.0.1:8545', data=json.dumps(dict(id=1,jsonrpc="2.0",method="eth_chainId",params=[])).encode(),
                              headers={'Content-Type':'application/json'})
                assert int(json.load(urlopen(req,timeout=2))['result'],16)==31337
                break
            except OSError:
                time.sleep(.1)
        else:
            raise TimeoutError('Node failed to start')
        first = issuer(password, password, 'issue fixtures/original.pdf', 'exit')
        cert = re.search(r'Issued (0x[0-9a-f]{64})',first).group(1)
        assert 'Verifier link http://127.0.0.1:5174/' in first
        duplicate = subprocess.run(['node','scripts/issuer.js'],
            input=password+'\nissue fixtures/original.pdf\nexit\n', capture_output=True, text=True, timeout=25)
        assert cert in duplicate.stderr and 'already registered' in duplicate.stderr
        assert 'Issued ' not in duplicate.stdout
        print('CLI returned the existing ID for duplicate PDF')
        issuer(password+'x', 'exit', success=False)
        again = issuer(password, f'verify {cert} fixtures/original.pdf', f'revoke {cert}',
                       f'verify {cert} fixtures/original.pdf', 'exit')
        assert 'Result Valid at block 2' in again and 'Result Revoked at block 3' in again
        print('CLI resumed, rejected incorrect password, verified at block 2 and revoked at block 3')
        record = json.loads((Path(temp)/'issuer.json').read_text())
        (Path(temp)/'trusted-registries.json').write_text('[]')
        result = subprocess.run(['node','scripts/verify.js',record['registry'],record['issuer'],cert,'fixtures/original.pdf'],
                                capture_output=True,text=True,timeout=10)
        assert result.returncode and 'Unapproved' in result.stderr
        assert all(password not in path.read_text() for path in Path(temp).glob('*.json'))
        print('CLI rejected unapproved deployment. Passphrase absent from saved lab files.')
    finally:
        lab.terminate()
        lab.wait(timeout=15)
    journal = Path(temp)/'chain.json'
    data = json.loads(journal.read_text())
    data['blocks'][-1]['hash'] = secrets.token_hex(32)
    journal.write_text(json.dumps(data))
    result = subprocess.run(command, capture_output=True, text=True, timeout=15)
    assert result.returncode and 'Cannot restore block 3' in result.stderr
    print('Lab refused a journal with an inconsistent block hash')
