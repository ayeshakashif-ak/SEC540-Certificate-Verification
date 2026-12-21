"""Run after npm run compile with ports 5173, 5174 and 8545 free. Uses an isolated state folder."""
from contextlib import contextmanager
import json
import os
from pathlib import Path
import secrets
import subprocess
from tempfile import TemporaryDirectory
import time
from urllib.request import Request, urlopen
from playwright.sync_api import sync_playwright

base = 'http://127.0.0.1:5173/'
verifier = 'http://127.0.0.1:5174/'
rpc_url = 'http://127.0.0.1:8545'

def height():
    data = dict(jsonrpc='2.0', method='eth_blockNumber', params=[], id=1)
    req = Request(rpc_url, data=json.dumps(data).encode(), headers={'Content-Type':'application/json'})
    return int(json.load(urlopen(req, timeout=3))['result'], 16)

@contextmanager
def lab():
    process = subprocess.Popen(['node', 'scripts/lab.js'])
    try:
        for _ in range(600):
            assert process.poll() is None, "Lab exited. Check ports and journal."
            try:
                urlopen(verifier+'trusted-registries.json', timeout=1).close()
                break
            except OSError:
                time.sleep(.1)
        else:
            raise TimeoutError("Lab did not start")
        yield
    finally:
        if process.poll() is None:
            process.terminate()
        process.wait(timeout=15)

def run(browser, temp):
    context = browser.new_context(permissions=['clipboard-write','clipboard-read'])
    context.set_default_timeout(30000)
    password = secrets.token_urlsafe(24)
    page = context.new_page()
    backup = Path(temp)/'backup.json'
    with lab():
        page.goto(base)
        page.fill('#password', password)
        page.fill('#repeat', password)
        page.click('#start')
        page.wait_for_selector('#approval')
        url = page.url
        _, _, _, _, registry, issuer = page.inner_text('#command').split()
        with page.expect_download() as out:
            page.click('#download')
        out.value.save_as(backup)
        assert password not in backup.read_text()
        employer = context.new_page()
        employer.goto(url+'&view=verify')
        employer.locator('#error').filter(has_text='Unapproved').wait_for()
        assert employer.locator('#verify').is_hidden()
        subprocess.run(['node','scripts/trust.js',registry,issuer],check=True)
        page.click('#approved')
        page.click('#details summary')
        page.click('#copyLink')
        page.wait_for_function("document.querySelector('#copyLink').textContent==='Copied'")
        link = page.evaluate('navigator.clipboard.readText()')
        assert link == url.replace(base, verifier)
        assert page.locator('#verify').count() == 0
        assert page.get_attribute('#openVerifier','href') == link
        page.set_input_files('#issue input','fixtures/original.pdf')
        page.click('#issue button')
        page.locator('#issue output').filter(has_text='Issued at').wait_for()
        cert = page.input_value('#revoke input[name=id]')
        assert len(cert) == 66 and cert in page.inner_text('#issue output')
        def check_duplicate():
            before = height()
            page.set_input_files('#issue input', dict(name='renamed.pdf', mimeType='application/pdf',
                                                      buffer=Path('fixtures/original.pdf').read_bytes()))
            page.click('#issue button')
            page.locator('#issue output').filter(has_text='already registered').wait_for()
            assert cert in page.inner_text('#issue output') and height() == before
            assert page.inner_text('#copyId') == 'Copy existing ID'
            print('Renamed PDF returned its original ID without a transaction at block', before)
        check_duplicate()
        assert height() == 2
        page.reload()
        page.fill('#secret', password)
        page.click('#unlock button')
        page.wait_for_selector('#lock')
        page.click('#lock')
        page.evaluate("localStorage.clear()")
        page.reload()
        page.set_input_files('#backup', backup)
        page.fill('#secret', password)
        page.click('#unlock button')
        page.wait_for_selector('#lock')
        print("Passed approval, issue, reload, lock and backup recovery")
        employer.goto(verifier)
        employer.click('#resume a')
        employer.wait_for_selector('#details')
        assert employer.url == link
        assert employer.evaluate('localStorage.length') == 0
        assert employer.locator('#issue,#revoke,#keys,#create,#unlock').count() == 0
        print('Separate portals, registry selection and isolated signing storage passed')
        employer.goto(link)
        employer.wait_for_selector('#details')
        assert employer.locator('#issue').is_hidden() and employer.locator('#revoke').is_hidden()
        def verify(pdf, expected, cid=cert):
            employer.fill('#verify input[name=id]',cid)
            employer.set_input_files('#verify input[name=pdf]',f'fixtures/{pdf}.pdf')
            employer.click('#verify button')
            employer.locator('#verify output').filter(has_text=expected).wait_for()
            result = employer.locator('#verify output').inner_text().splitlines()
            assert result[0] == expected and result[1] == f'Checked at block #{height()}'
            print(*result[:2])
        verify('modified','Mismatch')
        verify('original','NotFound','0x'+secrets.token_hex(32))
        verify('original','Valid')
        assert height() == 2
        # Approval changes and outages must clear a previously successful result.
        directory = Path(temp)/'trusted-registries.json'
        approved = directory.read_text()
        directory.write_text('[]')
        employer.click('#refresh')
        employer.locator('#verify output').filter(has_text='Unapproved').wait_for()
        directory.write_text(approved)
        employer.locator('#verify output').filter(has_text='Valid').wait_for(timeout=10000)
        employer.route('**/trusted-registries.json', lambda route: route.abort())
        employer.click('#refresh')
        employer.locator('#verify output').filter(has_text='Verification unavailable').wait_for()
        employer.unroute('**/trusted-registries.json')
        employer.click('#refresh')
        employer.locator('#verify output').filter(has_text='Valid').wait_for()
        print("Removed approval and directory outage both cleared Valid. Recovered after reconnect.")
        page.on('dialog',lambda d:d.accept())
        page.fill('#revoke input',cert)
        page.click('#revoke button')
        page.locator('#revoke output').filter(has_text='Gas used').wait_for()
        assert height() == 3
        employer.bring_to_front()
        employer.locator('#verify output').filter(has_text='Revoked').wait_for(timeout=10000)
        employer.click('#refresh')
        employer.locator('#events summary').filter(has_text='Revoked').wait_for()
        employer.locator('#verify output').filter(has_text='Revoked').wait_for()
        assert 'Checked at block #3' in employer.inner_text('#verify output')
        print("Employer updated automatically and after explorer refresh at block",height())
        with employer.expect_download() as out:
            employer.click('#export')
        data=json.loads(Path(out.value.path()).read_text())
        assert data['rows'][1]['blockHash']==data['rows'][2]['parentHash']
        assert data['issuer']==data['rows'][1]['signer']!=data['rows'][1]['relayer']
        verify('modified','Mismatch')
        employer.fill('#verify input[name=id]', '0x')
        employer.wait_for_timeout(3000)
        assert not employer.inner_text('#verify output')
        page.close()
        employer.close()
    with lab():
        assert height() == 3
        history = json.loads(subprocess.check_output(['node','scripts/history.js',registry,issuer],text=True))
        assert data == history
        result = subprocess.check_output(['node','scripts/verify.js',registry,issuer,cert,'fixtures/original.pdf'],text=True)
        assert result.splitlines()[-1] == 'Revoked'
        print("Restored identical registry history, CLI result",result.splitlines()[-1])
        page = context.new_page()
        page.goto(url)
        page.fill('#secret', password)
        page.click('#unlock button')
        check_duplicate()
        page.set_input_files('#issue input','fixtures/modified.pdf')
        page.click('#issue button')
        page.locator('#issue output').filter(has_text='Issued at').wait_for()
        assert height() == 4
        print("Restored issuer signed a new transaction at block",height())
        context.close()

with TemporaryDirectory() as temp, sync_playwright() as playwright:
    os.environ['SEC540_HOME'] = temp
    browser = playwright.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'))
    try:
        run(browser, temp)
    finally:
        browser.close()
