#!/usr/bin/env python3
content = open('api/index.ts').read()

# Fix: Remove extra } at line 430 that prematurely closes the login if block
# Line 429-430:
#         const userResult: any = await neonSql(`SELECT * FROM sf_users WHERE email = $1`, [email]);
#         }
# Should be:
#         const userResult: any = await neonSql(`SELECT * FROM sf_users WHERE email = $1`, [email]);

old = """        const userResult: any = await neonSql(`SELECT * FROM sf_users WHERE email = $1`, [email]);
        }
        const user = userResult[0];"""
new = """        const userResult: any = await neonSql(`SELECT * FROM sf_users WHERE email = $1`, [email]);
        const user = userResult[0];"""

if old in content:
    content = content.replace(old, new)
    print('Removed extra } at line 430')
else:
    print('ERROR: Could not find pattern')
    idx = content.find('const userResult')
    if idx >= 0:
        print(f'Found at {idx}: ...{content[idx-50:idx+100]}...')

open('api/index.ts', 'w').write(content)
