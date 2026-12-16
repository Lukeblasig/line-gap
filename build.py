import json, re
t=open('src/app.html').read(); u=open('src/linegap.user.js').read()
old=open('src/favicon.html').read()
fav="\n".join(re.findall(r'<link rel="(?:icon|apple-touch-icon)"[^>]*>', old))
tt=t.replace('<!--FAVICON-->',fav).replace('/*SHARED*/',open('src/shared.js').read()).replace('/*PARSERS*/',open('src/parsers.js').read())
page=tt.replace('__WORKER__','https://bitter-firefly-1a33.luke-blasig.workers.dev')
open('index.html','w').write(page)
w=open('worker.js').read(); i=w.index('const APP_PAGE = '); j=w.index('\n\n// Browser add-on')
w=w[:i]+'const APP_PAGE = '+json.dumps(page)+';'+w[j:]
i=w.index('const PP_USERSCRIPT = '); w=w[:i]+'const PP_USERSCRIPT = '+json.dumps(u)+';\n'
i=w.index('const PH_HISTORY = '); j=w.index('\n',i); w=w[:i]+'const PH_HISTORY = '+json.dumps(open('data/ph.json').read())+';'+w[j:]
open('worker.js','w').write(w); print("built")
