import urllib.request, time, json, urllib.error
BASE="https://siamsrb-serviceflow.vercel.app"
def get(path, token=None):
    h={}
    if token: h["Authorization"]="Bearer "+token
    r=urllib.request.Request(BASE+path, headers=h)
    try:
        with urllib.request.urlopen(r, timeout=20) as resp:
            return resp.status, resp.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()

bundle=None
for i in range(30):
    st,body=get("/")
    import re
    m=re.search(r'index-[A-Za-z0-9_-]+\.js', body)
    print(i, st, m.group(0) if m else '?')
    if m: bundle=m.group(0); break
    time.sleep(10)
print("BUNDLE", bundle)
st,body=get("/api/push/vapid-public-key"); print("vapid", st, body[:120])
st,body=get("/api/staff-users"); print("staff-users unauth", st, body[:150])
st,body=get("/api/prospect/my-enquiries"); print("my-enquiries unauth", st, body[:150])
