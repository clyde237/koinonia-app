const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const filename = path.join(__dirname, '../lib/auth-errors.ts');
const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const exportsObject = {};
vm.runInNewContext(output, { exports: exportsObject, Error }, { filename });
const { accessTokenFromResult, AuthTokenError } = exportsObject;

test('a valid mobile JWT is preserved', () => {
  assert.equal(accessTokenFromResult({ data: { token: 'signed.jwt' }, error: null }), 'signed.jwt');
});
test('a network or provider outage is not reported as an expired session', () => {
  for (const status of [0, 429, 500, 503]) {
    assert.throws(() => accessTokenFromResult({ data: null, error: { status } }), error => {
      assert.ok(error instanceof AuthTokenError);
      assert.ok(!error.message.includes('expiré'));
      return true;
    });
  }
});
test('only an actual rejected session prompts reconnection', () => {
  assert.throws(() => accessTokenFromResult({ data: null, error: { status: 401 } }), error => error.status === 401 && error.message.includes('expiré'));
});
