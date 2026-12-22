import json, re, hashlib
t=open('src/app.html').read(); u=open('src/linegap.user.js').read()
old=open('src/favicon.html').read()
ic={k:re.search(r'rel="'+rel+r'"[^>]*href="data:image/png;base64,([^"]+)"',old).group(1) for k,rel in (("icon","icon"),("touch","apple-touch-icon"))}
fav='<link rel="icon" type="image/png" href="/icon.png">\n<link rel="apple-touch-icon" href="/touch.png">' 
tt=t.replace('<!--FAVICON-->',fav).replace('/*SHARED*/',open('src/shared.js').read()).replace('/*PARSERS*/',open('src/parsers.js').read())
page=tt.replace('__WORKER__','https://bitter-firefly-1a33.luke-blasig.workers.dev')
ver=hashlib.sha1(page.encode()).hexdigest()[:10]; page=page.replace('__VER__',ver)
open('index.html','w').write(page)
w=open('worker.js').read(); i=w.index('const APP_VER = ') if 'const APP_VER = ' in w else w.index('const APP_PAGE = '); j=w.index('\n\n// Browser add-on')
w=w[:i]+'const APP_VER = '+json.dumps(ver)+';\nconst ICONS = '+json.dumps(ic)+';\nconst APP_PAGE = '+json.dumps(page)+';'+w[j:]
i=w.index('const PP_USERSCRIPT = '); w=w[:i]+'const PP_USERSCRIPT = '+json.dumps(u)+';\n'
i=w.index('const PH_HISTORY = '); j=w.index('\n',i); w=w[:i]+'const PH_HISTORY = '+json.dumps(open('data/ph.json').read())+';'+w[j:]
open('worker.js','w').write(w); print("built")
