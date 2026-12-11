#!/usr/bin/env python3
import json

# Update tsconfig to include api/index.ts
tsconfig = json.load(open('tsconfig.json'))
tsconfig['include'] = ['src', 'api/index.ts']
open('tsconfig.json', 'w').write(json.dumps(tsconfig, indent=2))
print('Updated tsconfig')

# Move runMigrations() outside the try block
content = open('api/index.ts').read()

old = """  try {
    await runMigrations();

    // ========== AUTH ROUTES ==========
    if (path.startsWith('/api/auth')"""
new = """  await runMigrations();

  try {
    // ========== AUTH ROUTES ==========
    if (path.startsWith('/api/auth')"""

if old in content:
    content = content.replace(old, new)
    print('Moved runMigrations outside try')
else:
    print('ERROR: Could not find pattern')
    # Show what we're looking for vs what's there
    idx = content.find('await runMigrations()')
    print(f'Found runMigrations at index {idx}')
    print(repr(content[idx:idx+200]))

open('api/index.ts', 'w').write(content)
