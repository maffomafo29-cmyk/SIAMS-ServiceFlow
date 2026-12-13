import json, urllib.request, urllib.error, time
BASE="https://siamsrb-serviceflow.vercel.app"
def call(method, path, body=None, token=None):
    data=json.dumps(body).encode() if body is not None else None
    h={"Content-Type":"application/json"}
    if token: h["Authorization"]="Bearer "+token
    r=urllib.request.Request(BASE+path, data=data, headers=h, method=method)
    try:
        with urllib.request.urlopen(r, timeout=30) as resp:
            return resp.status, json.loads(resp.read().decode() or "{}")
    except urllib.error.HTTPError as e:
        try: return e.code, json.loads(e.read().decode() or "{}")
        except Exception as ex: return e.code, {"raw":str(ex)}

ts=int(time.time())
pemail=f"probe{ts}@example.com"
st,su=call("POST","/api/auth/signup",{"email":pemail,"password":"Prospect2026!","full_name":"Probe Prospect"})
print("signup",st)
payload={"name":"Probe Prospect","contact":"+260900000099","email":pemail,"site":"Lusaka","request":"Probe enquiry please ignore","source":"website","wantAccount":True,"accountPassword":"Prospect2026!","guest_type":"registered","guestType":"registered"}
st,res=call("POST","/api/guest_enquiries",payload)
print("enquiry",st,json.dumps(res)[:600])
st,pl=call("POST","/api/auth/login",{"email":pemail,"password":"Prospect2026!"})
print("login",st)
tok=pl.get("token") or ""
st,my=call("GET","/api/prospect/my-enquiries",token=tok)
print("my",st,json.dumps(my)[:400])
