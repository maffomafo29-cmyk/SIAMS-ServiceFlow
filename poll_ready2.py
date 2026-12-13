import urllib.request, time, re
BASE="https://siamsrb-serviceflow.vercel.app"
target="index-CkAng0Fy.js"
for i in range(36):
    try:
        body=urllib.request.urlopen(BASE+"/?v="+str(i*1000), timeout=20).read().decode()
        m=re.search(r'index-[A-Za-z0-9_-]+\.js', body)
        print(i, m.group(0) if m else '?', flush=True)
        if m and m.group(0)==target:
            print("READY_NEW_BUNDLE"); break
    except Exception as e:
        print(i, "err", e, flush=True)
    time.sleep(10)
