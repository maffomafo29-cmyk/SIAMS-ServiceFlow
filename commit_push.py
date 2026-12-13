import subprocess
def run(args):
    r=subprocess.run(args, cwd='/home/rakazo/repos/SIAMS-ServiceFlow', capture_output=True, text=True)
    print(' '.join(args[:3]), '... rc=', r.returncode)
    print((r.stdout+r.stderr)[-800:])
    return r
run(['git','add','-A'])
run(['git','-c','user.name=maffomafo29','-c','user.email=maffomafo29@gmail.com','commit','-m','fix signed-up enquiry insert placeholder count, remove stray probe scripts'])
run(['git','push','origin','main'])
run(['git','rev-parse','--short','HEAD'])
run(['git','status','--short'])
