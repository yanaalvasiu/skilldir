import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isOpen, frontLicense } from '../src/lib/license';

const mit = 'MIT License\n\nCopyright (c) 2026 X. All rights reserved.\n\nPermission is hereby granted, free of charge, to any person';

test('open licenses may be copied', () => {
  for (const l of ['MIT', 'Apache-2.0', 'BSD-3-Clause license', 'MIT (see LICENSE)', 'MIT. See LICENSE', 'Apache-2.0 AND CC-BY-4.0'])
    assert.ok(isOpen(null, l, null), l);
  assert.ok(isOpen('MIT', null, null));
  assert.ok(isOpen(null, 'Complete terms in LICENSE.txt', mit));
});

test('unclear or restricted licenses may not', () => {
  assert.ok(!isOpen(null, null, null));
  assert.ok(!isOpen('NOASSERTION', null, null));
  for (const l of ['Proprietary', 'LicenseRef-MITNC-1.0', 'Complete terms in LICENSE.txt', 'CC-BY-NC-4.0', 'PolyForm Noncommercial 1.0.0', 'Biopython License Agreement'])
    assert.ok(!isOpen('MIT', l, null), l);
  assert.ok(!isOpen('MIT', null, '© 2025 Vendor. All rights reserved. Use is governed by your agreement.'));
  assert.ok(!isOpen('MIT', 'Proprietary', mit));
});

test('reads the raw license line', () => {
  assert.equal(frontLicense('---\nname: a\nlicense: "MIT"\n---\nbody'), 'MIT');
  assert.equal(frontLicense('---\nname: a\n---\nlicense: MIT'), null);
});
