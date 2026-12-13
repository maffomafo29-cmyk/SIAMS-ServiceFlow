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
        except Exception: return e.code, {}

print("unauth staff-users:", call("GET","/api/staff-users"))
print("unauth my-enquiries:", call("GET","/api/prospect/my-enquiries"))

st,login=call("POST","/api/auth/login",{"email":"admin@siams.co.zm","password":"ServiceFlow2026!"})
tok=login.get("token") or (login.get("data") or {}).get("token") or ""
print("admin login:", st, "token?", bool(tok), "role:", (login.get("user") or {}).get("role"))

st,lst=call("GET","/api/staff-users",token=tok)
users=lst.get("data") or []
print("staff list:", st, [(u.get("email"),u.get("role"),u.get("active")) for u in users])

tmp_email=f"qa.temp{int(time.time())}@siams.co.zm"
st,created=call("POST","/api/staff-users",{"full_name":"QA Temp Engineer","email":tmp_email,"password":"TempPass2026!","role":"engineer"},tok)
print("create staff:", st, (created.get("data") or {}).get("email"), (created.get("data") or {}).get("permissions"))
tid=(created.get("data") or {}).get("id")
st,tl=call("POST","/api/auth/login",{"email":tmp_email,"password":"TempPass2026!"})
print("temp login:", st, bool(tl.get("token")))
st,upd=call("PUT",f"/api/staff-users/{tid}",{"active":False},tok)
print("deactivate:", st, (upd.get("data") or {}).get("active"))
st,tl2=call("POST","/api/auth/login",{"email":tmp_email,"password":"TempPass2026!"})
print("temp login after deactivate (expect 403):", st, tl2.get("error"))
st,dele=call("DELETE",f"/api/staff-users/{tid}",token=tok)
print("delete staff:", st, dele)

# prospect round-trip
pemail=f"qa.prospect{int(time.time())}@example.com"
st,su=call("POST","/api/auth/signup",{"email":pemail,"password":"Prospect2026!","full_name":"QA Prospect"})
print("prospect signup:", st, su.get("ok"))
st,enq=call("POST","/api/guest_enquiries",{"name":"QA Prospect","contact":"+260900000001","email":pemail,"site":"Lusaka","request":"QA verification enquiry — cold room cooling slow","source":"website","wantAccount":True,"accountPassword":"Prospect2026!","guest_type":"registered"})
row=enq.get("data") or {}
print("signed-up enquiry:", st, row.get("wo_number"), "guest_type:", row.get("guest_type"), "account_email:", row.get("account_email"))
eid=row.get("id")
st,pl=call("POST","/api/auth/login",{"email":pemail,"password":"Prospect2026!"})
ptok=pl.get("token") or ""
print("prospect login:", st, bool(ptok))
st,my=call("GET","/api/prospect/my-enquiries",token=ptok)
print("my-enquiries:", st, [(r.get("wo_number"),r.get("status")) for r in (my.get("data") or [])])
if eid:
    st,dele=call("DELETE",f"/api/guest_enquiries/{eid}",token=tok)
    print("cleanup enquiry delete (admin):", st, dele.get("ok"))
print("DONE")
