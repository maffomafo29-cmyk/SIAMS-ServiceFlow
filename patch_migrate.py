import pathlib
root=pathlib.Path('/home/rakazo/repos/SIAMS-ServiceFlow')
p=root/'api/index.ts'; s=p.read_text()
def rep(old,new,label):
    global s
    assert s.count(old)==1,(label,s.count(old))
    s=s.replace(old,new,1)

# add account_email ALTER TABLE to runMigrations
rep("""    await neonSql(`ALTER TABLE sf_users ADD COLUMN IF NOT EXISTS permissions JSONB DEFAULT '{}'::jsonb`);""",
"""    await neonSql(`ALTER TABLE sf_users ADD COLUMN IF NOT EXISTS permissions JSONB DEFAULT '{}'::jsonb`);
    await neonSql(`ALTER TABLE sf_users ADD COLUMN IF NOT EXISTS active BOOLEAN DEFAULT TRUE`);""",'perms')

rep("""    await neonSql(`ALTER TABLE sf_users ADD COLUMN IF NOT EXISTS active BOOLEAN DEFAULT TRUE`);""",
"""    await neonSql(`ALTER TABLE sf_users ADD COLUMN IF NOT EXISTS active BOOLEAN DEFAULT TRUE`);
    await neonSql(`ALTER TABLE sf_guest_enquiries ADD COLUMN IF NOT EXISTS account_email TEXT`);""",'active')
rep("""    await neonSql(`ALTER TABLE sf_sessions (`""",
"""    await neonSql(`ALTER TABLE sf_guest_enquiries ADD COLUMN IF NOT EXISTS account_email TEXT`);
    await neonSql(`\n    CREATE TABLE IF NOT EXISTS sf_sessions (`""",'sf sessions')

# also add to the already-patched guest_enquiries INSERT ensure account_email column exists
rep("""        const account_email = body.email || body.account_email || (contact && String(contact).includes('@') ? contact : null);""",
"""        const account_email = body.email || body.account_email || (contact && String(contact).includes('@') ? contact : null);""",'email') # unchanged

p.write_text(s); print('migrations patched')
