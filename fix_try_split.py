#!/usr/bin/env python3
import json

# Update tsconfig to include api/index.ts
tsconfig = json.load(open('tsconfig.json'))
tsconfig['include'] = ['src', 'api/index.ts']
open('tsconfig.json', 'w').write(json.dumps(tsconfig, indent=2))
print('Updated tsconfig')

content = open('api/index.ts').read()

# Split the single try into two: one for runMigrations, one for routes
old = """  try {
    await runMigrations();

    // ========== AUTH ROUTES ==========
    if (path.startsWith('/api/auth'))"""

new = """  try {
    await runMigrations();
  } catch (err: any) {
    console.error('Migration error:', err);
    res.status(500).json({ error: err.message || 'Migration failed' });
    return;
  }

  try {
    // ========== AUTH ROUTES ==========
    if (path.startsWith('/api/auth'))"""

if old in content:
    content = content.replace(old, new)
    print('Split try into two blocks')
else:
    print('ERROR: Could not find pattern')
    idx = content.find('await runMigrations()')
    print(repr(content[idx-80:idx+200]))

open('api/index.ts', 'w').write(content)
