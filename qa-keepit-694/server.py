from http.server import ThreadingHTTPServer,BaseHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlparse,parse_qs,unquote
from email.parser import BytesParser
from email.policy import default
import re,copy,mimetypes,zipfile,json,threading,time,hashlib
ROOT=Path('/home/user/Workspace/Keepit-OCR');QA=Path('/home/user/qa-keepit-694');VERSION=json.loads((ROOT/'manifest.json').read_text())['version'];ZIP_DIR=ROOT.parent/'Keepit-OCR-Zip';ZIP_PATH=ZIP_DIR/('Keepit - Optimize Test-v'+VERSION+'.zip');Z=zipfile.ZipFile(ZIP_PATH if ZIP_PATH.exists() else max(ZIP_DIR.glob('Keepit - Optimize Test-v*.zip'),key=lambda p:tuple(map(int,p.stem.rsplit('v',1)[1].split('.')))))
remote=[];calls=[];lock=threading.RLock();control={}
class Handler(BaseHTTPRequestHandler):
 def send(self,data,status=200,mime='application/json'):
  if not isinstance(data,bytes):data=json.dumps(data).encode()
  self.send_response(status);self.send_header('Content-Type',mime);self.send_header('Content-Length',str(len(data)));self.send_header('Cache-Control','no-store');self.end_headers();self.wfile.write(data)
 def do_GET(self):
  url=urlparse(self.path);path=unquote(url.path).lstrip('/')
  if path=='qa/weekly.docx':return self.send(Path('/home/user/Workspace/Uploads/report_templates_Weekly Operations Report.docx').read_bytes(),200,'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
  if path=='favicon.ico':return self.send(b'',200,'image/x-icon')
  if path.startswith('mock-drive/'):
   with lock:
    calls.append({'method':'GET','path':self.path,'token':self.headers.get('Authorization'),'bytes':next((len(r['body'])for r in remote if r['id']==path.split('/')[-1]),0)})
    if control.get('delayMs'):time.sleep(control['delayMs']/1000)
    if control.get('error'):return self.send({'error':{'errors':[{'reason':control.get('reason','forbidden')}]}},control['error'])
    if path=='mock-drive/files':
     rows=[{'id':r['id'],'size':str(len(r['body'])),'version':str(r.get('version',1)),'md5Checksum':hashlib.md5(r['body']).hexdigest(),'appProperties':r['properties']}for r in remote]
     query=parse_qs(url.query).get('q',[''])[0];owner=re.search(r"key='accountId' and value='((?:\\.|[^'])*)'",query)
     if owner:
      account=re.sub(r"\\(.)",r"\1",owner.group(1));rows=[r for r in rows if r['appProperties'].get('accountId')==account]
     if control.get('foreign') and rows:rows[0]['appProperties']={**rows[0]['appProperties'],'accountId':'another-account'}
     if control.get('dataset') and rows:rows.append({**rows[0],'id':'other-dataset-file','appProperties':{**rows[0]['appProperties'],'datasetId':'11111111-1111-4111-8111-111111111111'}})
     return self.send({'files':rows})
    row=next((r for r in remote if r['id']==path.split('/')[-1]),None)
    if row:return self.send(row['body']+(b'corrupt' if control.get('corrupt') else b''),200,'application/octet-stream')
    return self.send({},404)
  if '..' in Path(path).parts:return self.send({},403)
  if path.startswith('qa/'):p=QA/path[3:];key=path[3:]
  else:
   key=path.removeprefix('source/');p=ROOT/key
  if path.startswith('source/js/background/') and 'build=691' in self.headers.get('Referer','') and key in ['js/background/drive-sync.js','js/background/sync-library.js','js/background/sync-inbox.js']:p=QA/'fixture691'/key
  if path=='source/js/background/drive-sync.js' and 'build=693' in self.headers.get('Referer',''):p=QA/'baseline'/key
  if p.is_file():data=p.read_bytes()
  elif key in Z.namelist():data=Z.read(key)
  else:return self.send({},404)
  mime=mimetypes.guess_type(key)[0]or'application/octet-stream'
  if key.endswith(('.js','.mjs')):mime='application/javascript'
  if key in ['shim.js','peer.js']:data=re.sub(rb"getManifest:\(\)=>\(\{version:'[0-9.]+'\}\)",("getManifest:()=>({version:'"+VERSION+"'})").encode(),data)
  if not path.startswith('qa/')and key.endswith('.html'):data=data.replace(b'<head>',b'<head><script src="/qa/shim.js"></script>',1)
  if key=='js/background/auth.js' and 'authBaseline=720' in self.headers.get('Referer',''):data=(QA/'baseline/js/background/auth720.js').read_bytes()
  if key=='js/dashboard/documents-context.js':data=data.replace(b"if (location.protocol !== 'chrome-extension:' && location.protocol !== 'moz-extension:') return;",b'/* QA HTTP adapter */')
  if key=='js/content/keepit-bar.js':data=data.replace(b'/^(chrome|moz)-extension:$/.test(location.protocol)',b'true').replace(b'(window.top !== window && !DOCUMENTS_HOST)',b'false')
  self.send(data,200,mime)
 def do_POST(self):
  global control
  body=self.rfile.read(int(self.headers.get('Content-Length','0')))
  if self.path=='/qa/control':
   with lock:
    params=json.loads(body);control=params.get('control',{})
    if params.get('reset'):remote.clear();calls.clear()
    action=params.get('action')
    if action=='reverse':remote.reverse()
    if action=='remove' and remote:remote.pop(params.get('index',0))
    if action=='corrupt' and remote:
     row=next((r for r in remote if json.loads(r['body'][4:4+int.from_bytes(r['body'][:4],'big')])['files']),remote[params.get('index',-1)]);row['body']=row['body'][:-1]+bytes([row['body'][-1]^1]);row['version']=row.get('version',1)+1
    if action=='missing-dependency' and remote:
     row=remote[-1];n=int.from_bytes(row['body'][:4],'big');h=json.loads(row['body'][4:4+n]);h['requires']=['f'*64];b=json.dumps(h,separators=(',',':')).encode();row['body']=len(b).to_bytes(4,'big')+b+row['body'][4+n:];row['properties']['contentHash']=hashlib.sha256(row['body']).hexdigest()
    if action=='add-ownerless' and remote:
     row=copy.deepcopy(remote[0]);row['id']='ownerless-file';row['properties'].pop('accountId',None);remote.insert(0,row)
    if action=='many-foreign' and remote:
     source=next(r for r in remote if r['properties'].get('accountId')=='account-B')
     for i in range(300):
      row=copy.deepcopy(source);row['id']='foreign-'+str(i);remote.insert(0,row)
    if action=='bad-own-hash' and remote:
     row=copy.deepcopy(next(r for r in remote if r['properties'].get('accountId')=='account-A'));row['id']='bad-own-hash';row['properties']['contentHash']='bad';remote.insert(0,row)
    summaries=[]
    for row in remote:
     payload=row['body'];length=int.from_bytes(payload[:4],'big');header=json.loads(payload[4:4+length]);summaries.append({'schema':header['schema'],'requires':header.get('requires',[]),'wireBytes':len(payload),'files':header['files'],'descriptors':header['packet']['files'],'events':header['packet']['events'],'payloadBytes':len(payload)-4-length})
    return self.send({'files':len(remote),'calls':calls,'properties':[r['properties']for r in remote],'summaries':summaries})
  if self.path.startswith('/mock-drive/upload'):
   with lock:
    calls.append({'method':'POST','path':self.path,'token':self.headers.get('Authorization')})
    if control.get('delayMs'):time.sleep(control['delayMs']/1000)
    if control.get('error'):return self.send({'error':{'errors':[{'reason':control.get('reason','forbidden')}]}},control['error'])
    msg=BytesParser(policy=default).parsebytes(('Content-Type: '+self.headers['Content-Type']+'\r\nMIME-Version: 1.0\r\n\r\n').encode()+body)
    parts=list(msg.iter_parts());metadata=json.loads(parts[0].get_payload(decode=True));payload=parts[1].get_payload(decode=True)
    if metadata['parents']!=['appDataFolder']:return self.send({},400)
    row={'id':'file-'+str(len(remote)+1),'properties':metadata['appProperties'],'body':payload};remote.append(row);return self.send({'id':row['id'],'version':'1','md5Checksum':hashlib.md5(payload).hexdigest()})
  if self.path.startswith('/qa/')or self.path=='/results':
   name=self.path.split('/')[-1];name='viewer-results'if name=='results'and self.path!='/results'else'lifecycle-results'if self.path=='/results'else name
   if name=='errors':name='errors.jsonl'
   else:name+='.json'
   if name.endswith('.jsonl'):
    with (QA/name).open('ab')as f:f.write(body+b'\n')
   else:(QA/name).write_bytes(body)
   return self.send({'ok':True})
  self.send({},404)
 def log_message(self,*args):pass
for port in [8199,8200,8201]:threading.Thread(target=ThreadingHTTPServer(('0.0.0.0',port),Handler).serve_forever,daemon=True).start()
print('QA servers 8199,8200,8201 ready',flush=True)
threading.Event().wait()
