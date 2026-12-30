"""Browser mock: photo+sketch upload, online practice records, opt-in share, cross-device view."""
from pathlib import Path
from threading import Thread
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from functools import partial
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect
import re
import os,time,json,base64,struct,zlib,hashlib
from datetime import datetime,timezone
root=Path(__file__).resolve().parents[3]
srv=ThreadingHTTPServer(('127.0.0.1',8829),partial(SimpleHTTPRequestHandler,directory=str(root)))
Thread(target=srv.serve_forever,daemon=True).start()
url='http://127.0.0.1:8829/test/ildan-sseobom/supabase-staging/'
student='10000000-0000-4000-8000-000000000015'
therapist='10000000-0000-4000-8000-000000000016'
bucket='ildan-practice-media'
stored=[];uploaded=[];remote_clinical=[];api_calls=[];browser_requests=[];read_notifications=[];push_calls=[];push_devices=set();feedback={};daily=[]
def png():
 raw=b''.join(b'\0'+b'\xe1\x93\x65'*24 for _ in range(24))
 def chunk(tag,data):return struct.pack('>I',len(data))+tag+data+struct.pack('>I',zlib.crc32(tag+data)&0xffffffff)
 return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',24,24,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(raw))+chunk(b'IEND',b'')
def init(page,role,planner_enabled=False):
 uid=therapist if role=='therapist' else student
 session={'access_token':'fake.browser.qa.jwt','refresh_token':'test','token_type':'bearer','expires_in':3600,'expires_at':int(time.time())+3600,
 'user':{'id':uid,'email':'qa@example.invalid','aud':'authenticated','role':'authenticated','app_metadata':{},'user_metadata':{},'created_at':'2026-10-15T00:00:00Z'}}
 page.add_init_script("(()=>{const s="+json.dumps(session)+";localStorage.setItem('sb-miohovwmhmtcvkurjamm-auth-token',JSON.stringify(s));localStorage.setItem('ildanPersonalDevice','yes')})()")
 def route_api(route):
  path=urlsplit(route.request.url).path
  method=route.request.method
  headers={'Access-Control-Allow-Origin':'http://127.0.0.1:8829','Access-Control-Allow-Headers':'apikey,authorization,content-type',
  'Access-Control-Allow-Methods':'POST,GET,OPTIONS'}
  if method=='OPTIONS':route.fulfill(status=204,headers=headers);return
  payload=route.request.post_data_json if method=='POST' else {}
  name=path.split('/ildan-api/')[-1];api_calls.append((name,method));code=200;data={}
  if name=='me':data={'user':{'id':uid,'role':role,'nickname':'연습계정','trial':True}}
  elif name=='practice-records' and method=='GET':
   data={'records':[{'id':row['id'],'kind':'student','student':'가상 학생','studentId':student,'author':'연습 학생',
    'createdAt':row.get('createdAt',datetime.now(timezone.utc).isoformat()),'updatedAt':row.get('updatedAt',datetime.now(timezone.utc).isoformat()),'shared':row['shared'],'practice':True,
    'photoPaths':row['entry'].get('photos',[]) if role!='therapist' else [],
    'entry':{**row['entry'],'photos':['https://miohovwmhmtcvkurjamm.supabase.co/storage/v1/object/sign/'+bucket+'/'+p+'?token=test' for p in row['entry'].get('photos',[])]}}
    for row in stored if role!='therapist' or row['shared']]}
  elif name=='practice-media-sign':
   n=len(uploaded)+1
   data={'path':student+'/00000000-0000-4000-8000-'+str(n).zfill(12)+'.jpg','bucket':bucket,'token':'qa-upload','maxBytes':2097152}
  elif name=='practice-records' and method=='POST':
   new_id=f'00000000-0000-4000-8000-{57+len(stored):012d}'
   stored.append({'id':new_id,'entry':payload['entry'],'shared':payload['share'],'updatedAt':datetime.now(timezone.utc).isoformat()})
   code=201;data={'record':{'id':stored[-1]['id'],'shared':payload['share']}}
  elif name=='practice-update':
   if not stored or payload['recordId']!=stored[0]['id']:
    code=403;data={'error':'수정 대상 없음'}
   elif payload['expectedUpdatedAt']!=stored[0]['updatedAt']:
    code=409;data={'error':'다른 기기에서 수정된 기록'}
   else:
    stored[0]['entry']=payload['entry'];stored[0]['shared']=payload['share'];stored[0]['updatedAt']='2026-10-15T11:11:00Z'
    data={'ok':True,'record':{'id':stored[0]['id'],'updatedAt':stored[0]['updatedAt'],'shared':stored[0]['shared']}}
  elif name=='practice-share':
   stored[0]['shared']=True;data={'ok':True,'shared':True}
  elif name=='practice-unshare':
   stored[0]['shared']=False;data={'ok':True,'shared':False}
  elif name=='practice-delete':
   stored.clear();feedback.clear();daily.clear();data={'ok':True,'deleted':True}
  elif name=='practice-notifications' and method=='GET':
   if role!='therapist':code=403;data={'error':'치료사 전용입니다.'}
   else:
    notices=[{'id':'10000000-0000-4000-8000-000000000091','recordId':stored[0]['id'],'studentId':student,
     'type':'shared','createdAt':datetime.now(timezone.utc).isoformat(),'readAt':read_notifications[-1] if read_notifications else None}] if stored and stored[0]['shared'] else []
    data={'notifications':notices,'unreadCount':sum(not n['readAt'] for n in notices)}
  elif name=='practice-notification-read' and method=='POST':
   if role!='therapist':code=403;data={'error':'치료사 전용입니다.'}
   elif payload.get('notificationId')!='10000000-0000-4000-8000-000000000091':code=404;data={'error':'알림 없음'}
   else:read_notifications.append(datetime.now(timezone.utc).isoformat());data={'ok':True}

  elif name=='practice-feedback' and method=='GET':
   data={'feedback':[{'recordId':rid,**item} for rid,item in feedback.items()
    if any(row['id']==rid and row['shared'] for row in stored)]}
  elif name=='practice-feedback' and method=='POST':
   if role!='therapist':code=403;data={'error':'치료사 전용'}
   else:
    feedback[payload['recordId']]={'reaction':payload.get('reaction'),'text':payload.get('text') or ''}
    data={'ok':True}
  elif name=='practice-feedback-delete':
   if role!='therapist':code=403;data={'error':'치료사 전용'}
   else:feedback.pop(payload.get('recordId'),None);data={'ok':True,'deleted':True}
  elif name=='practice-checkins' and method=='GET':
   data={'checkins':[row for row in daily if role!='therapist' or row.get('shared')]}
  elif name=='practice-checkins' and method=='POST':
   data={'ok':True,'day':payload['day'],'shared':bool(payload.get('share'))}
   daily[:]=[x for x in daily if x['day']!=payload['day']]
   daily.append({'id':'00000000-0000-4000-8000-000000000096','studentId':student,'kind':'student',
    'day':payload['day'],'waking':payload.get('waking'),'movement':payload.get('movement'),
    'worry':payload.get('worry'),'sleepOnset':payload.get('sleepOnset'),
    'repeating':payload.get('repeating'),'worryImpact':payload.get('worryImpact'),
    'ticBother':payload.get('ticBother'),'shared':bool(payload.get('share'))})
  elif name=='practice-checkin-delete':
   daily[:]=[x for x in daily if x['day']!=payload['day']];data={'ok':True,'deleted':True}
  elif name=='push-config':
   data={'enabled':True,'publicKey':'B'*86}
  elif name=='push-status':
   data={'count':len(push_devices),'subscriptions':[{'id':'00000000-0000-4000-8000-000000000088','deviceLabel':'QA 폰','endpointHash':hashlib.sha256(next(iter(push_devices)).encode()).hexdigest()}] if push_devices else []}
  elif name=='push-subscribe':
   push_calls.append('subscribe');push_devices.add(payload['subscription']['endpoint']);data={'ok':True}
  elif name=='push-unsubscribe':
   push_calls.append('unsubscribe');push_devices.discard(payload.get('endpoint'));data={'ok':True}
  elif name=='push-test':
   push_calls.append('test');data={'ok':True,'providerAccepted':True,'deviceArrivalUnverified':True}
  elif name=='students':data={'students':[{'id':student,'nickname':'가상 학생'}]}
  elif name=='accounts':data={'accounts':[]}
  elif name=='drive/status':data={'connected':False,'configured':False,'backupEnabled':False}
  elif name=='invites':data={'invites':[]}
  elif name=='session-notes':data={'notes':[]}
  else:
   if method=='POST':remote_clinical.append(name)
   data={'records':[]}
  route.fulfill(status=code,headers=headers,content_type='application/json',body=json.dumps(data,ensure_ascii=False))
 def route_storage(route):
  method=route.request.method
  if method in ('PUT','POST'):uploaded.append(method)
  headers={'Access-Control-Allow-Origin':'http://127.0.0.1:8829','Access-Control-Allow-Headers':'apikey,authorization,content-type,x-upsert',
  'Access-Control-Allow-Methods':'POST,GET,PUT,OPTIONS'}
  if method=='OPTIONS':route.fulfill(status=204,headers=headers);return
  if method=='GET' and 'token=expired' in route.request.url:route.fulfill(status=403,headers=headers,body='expired');return
  if method=='GET':route.fulfill(status=200,headers=headers,content_type='image/png',body=png());return
  route.fulfill(status=200,headers=headers,content_type='application/json',body='{"Key":"test"}')
 def route_planner(route):
  headers={'Access-Control-Allow-Origin':'http://127.0.0.1:8829','Access-Control-Allow-Headers':'apikey,authorization,content-type','Access-Control-Allow-Methods':'POST,GET,OPTIONS'}
  if route.request.method=='OPTIONS':route.fulfill(status=204,headers=headers);return
  if route.request.method!='GET':route.fulfill(status=403,headers=headers,body='{}');return
  data={'enabled':planner_enabled,'rows':[{'id':'00000000-0000-4000-8000-000000000099','time':'09:00','name':'가상 기상','optional':False}] if role=='student' else [],'weekdays':{},'templateRevision':1,'days':[]}
  route.fulfill(status=200,headers=headers,content_type='application/json',body=json.dumps(data,ensure_ascii=False))
 page.route('**/functions/v1/ildan-life-planner/**',route_planner)
 page.route('**/functions/v1/ildan-api/**',route_api)
 page.route('**/storage/v1/object/**',route_storage)
checks=[]
with sync_playwright() as p:
 browser=p.chromium.launch(headless=True,executable_path=os.environ.get('CHROME_BIN') or '/usr/bin/google-chrome',args=['--no-sandbox'])
 for width in [390,1440]:
  page=browser.new_page(viewport={'width':width,'height':900})
  errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.on('request',lambda req:browser_requests.append((req.method,urlsplit(req.url).path)) if ('miohovwmhmtcvkurjamm' in req.url) else None)
  init(page,'student');page.goto(url,wait_until='domcontentloaded',timeout=30000)
  page.locator('#photoUpload').wait_for(timeout=20000)
  assert page.locator('#saveEntry').inner_text().strip()=='💾 연습 기록 저장하기'
  assert page.locator('input[name=practiceShare]').count()==1
  page.locator('textarea[name=note]').fill('가상의 연습 기록입니다.')
  page.locator('input[name=practiceShare]').check()
  page.locator('#photoUpload').set_input_files({'name':'sample.png','mimeType':'image/png','buffer':png()})
  page.locator('.photo-thumbnail img').wait_for(timeout=10000)
  page.locator('#showDrawing').click()
  canvas=page.locator('#noteCanvas');canvas.scroll_into_view_if_needed();bb=canvas.bounding_box()
  page.mouse.move(bb['x']+10,bb['y']+15);page.mouse.down();page.mouse.move(bb['x']+90,bb['y']+65,steps=8);page.mouse.up()
  ink=page.locator('#noteCanvas').evaluate("c=>{const v=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=0;i<v.length;i+=16)if(v[i]<150||v[i+1]<150||v[i+2]<150)n++;return n}")
  if ink<1:print('SKETCH_DIAGNOSTIC',{'viewport':width,'canvas_bounds':bb,'scrollY':page.evaluate('scrollY'),'drawPanel':page.locator('#drawPanel').is_visible(),'ink_pixels':ink})
  assert ink>0, 'pointer stroke must alter the actual canvas bitmap'
  page.locator('#saveEntry').click()
  try:page.locator('.practice-cloud-record').wait_for(timeout=12000)
  except Exception as e:
   print('PHOTO_SYNC_FAILURE',{'uploaded':uploaded,'stored':stored,'errors':errors,
     'toast':page.locator('#toast').inner_text() if page.locator('#toast').count() else None,
     'status':page.locator('#photoProgress').inner_text() if page.locator('#photoProgress').count() else None,
     'bodyTail':page.locator('body').inner_text()[-450:], 'apiCalls':api_calls[-15:],'requests':browser_requests[-15:]})
   raise
  assert len(stored)>=1 and stored[-1]['shared']==True
  assert len(stored[-1]['entry']['photos'])==1 and uploaded
  assert 'sketch' in stored[-1]['entry']
  assert page.locator('.practice-cloud-record .saved-photo-grid img').count()>=1
  # Edit the SAME record and re-upload a replacement photo; keep same record ID.
  original=stored[0]['id'];old_photo=stored[0]['entry']['photos'][0]
  page.locator('[data-practice-edit]').click()
  page.locator('#saveEntry').get_by_text('수정 내용 저장하기').wait_for(timeout=10000)
  assert page.locator('textarea[name=note]').input_value()=='가상의 연습 기록입니다.'
  assert page.locator('.photo-thumbnail').count()==1, 'old photo must remain editable'
  assert page.locator('input[name=practiceShare]').is_checked(), 'share consent retained'
  assert page.locator('#drawPanel').is_visible(), 'previous drawing should reopen'
  page.locator('textarea[name=note]').fill('수정한 가상 기록 - 편집 완료')
  page.locator('[data-remove-photo="0"]').click()
  page.locator('#photoUpload').set_input_files({'name':'replacement.png','mimeType':'image/png','buffer':png()})
  page.locator('.photo-thumbnail img').wait_for(timeout=10000)
  assert page.locator('.photo-thumbnail').count()==1
  page.locator('#saveEntry').click()
  page.locator('.practice-cloud-record').wait_for(timeout=12000)
  assert len(stored)==1 and stored[0]['id']==original, 'update cannot create a duplicate'
  assert stored[0]['entry']['note']=='수정한 가상 기록 - 편집 완료'
  assert len(stored[0]['entry']['photos'])==1 and stored[0]['entry']['photos'][0]!=old_photo, 'photo replaced'
  assert stored[0]['shared'] and 'sketch' in stored[0]['entry'], 'drawing and sharing preserved'
  assert '수정한 가상 기록' in page.locator('.practice-cloud-record').first.inner_text()
  # Old IndexedDB records in the same student's browser also support edit-in-place.
  page.evaluate("""async(uid)=>{
   const m=await import('./trial-media.mjs');
   await m.savePracticeRecord(uid,'student',{date:new Date().toISOString().slice(0,10),note:'이전 기기 기록'});
  }""",student)
  page.reload(wait_until='domcontentloaded')
  page.locator('[data-workspace-target="history"]').click()
  page.locator('.device-only-record').wait_for(timeout=15000)
  page.locator('.device-only-record [data-practice-edit]').click()
  page.locator('#saveEntry').get_by_text('이 기기에 수정 저장하기').wait_for(timeout=10000)
  assert page.locator('textarea[name=note]').input_value()=='이전 기기 기록'
  assert not page.locator('.practice-sync-box').is_visible(),'no server share for old local note'
  page.locator('textarea[name=note]').fill('이 기기에 수정된 기록')
  previous_api=len([x for x in api_calls if x==('practice-update','POST')])
  page.locator('#saveEntry').click()
  page.locator('.device-only-record').wait_for(timeout=13000)
  assert page.locator('.device-only-record').count()==1,'device edit must not create duplicate'
  assert '이 기기에 수정된 기록' in page.locator('.device-only-record').inner_text()
  assert len([x for x in api_calls if x==('practice-update','POST')])==previous_api,'local edit must not be uploaded'
  page.locator('[data-workspace-target="writingCalendar"]').click()
  assert page.locator('#writingCalendar .writing-summary').is_visible(), 'student calendar must open'
  page.locator('[data-workspace-target="history"]').click()
  page.once('dialog',lambda d:d.accept())
  page.locator('.device-only-record [data-practice-transfer]').click()
  page.locator('.practice-cloud-record').first.wait_for(timeout=15000)
  page.wait_for_timeout(700)
  assert len(stored)==2, ('one cloud copy',stored)
  assert stored[-1]['shared'] is False, 'transfer must stay private'
  synced=page.evaluate("""async(uid)=>{const m=await import('./trial-media.mjs');return (await m.listPracticeRecords(uid)).filter(x=>x.syncedTo&&x.transferState==='done').length}""",student)
  assert synced==1, 'verified transfer retains a device original'
  page.locator('[data-workspace-target="writingCalendar"]').click()
  assert page.locator('#writingCalendar .writing-summary strong').nth(1).inner_text().strip()=='2건', 'transferred local original must not count twice'
  page.evaluate("""async(uid)=>{
   const media=await import('./trial-media.mjs');
   const photo=document.createElement('canvas');photo.width=24;photo.height=24;photo.getContext('2d').fillRect(0,0,24,24);
   await media.savePracticeRecord(uid,'student',{photos:[photo.toDataURL('image/jpeg',0.7)]});
   await media.savePracticeRecord(uid,'student',{sketch:JSON.stringify([[[12,12],[80,80]]])});
  }""",student)
  page.reload(wait_until='domcontentloaded')
  page.locator('[data-workspace-target="history"]').click()
  page.once('dialog',lambda d:d.accept())
  page.locator('#transferAllDevice').click()
  page.wait_for_timeout(850)
  assert len(stored)==4, ('bulk transfer of photo-only and sketch-only records',len(stored))
  assert all(not item['shared'] for item in stored[1:]), 'every imported item must remain private'
  assert any(len(x['entry'].get('photos',[]))==1 and x['entry'].get('date') for x in stored[1:]), 'photo-only import has valid date without fabricated narrative'
  assert any('sketch' in x['entry'] for x in stored[1:]), 'drawing-only note survives cloud transfer'
  originals=page.evaluate("""async(uid)=>{const m=await import('./trial-media.mjs');return (await m.listPracticeRecords(uid)).filter(x=>x.syncedTo&&x.transferState==='done').length}""",student)
  assert originals==3, 'all three original device records must be preserved'

  # One-click daily check: zero is not the same as unanswered; shared only with consent.
  page.locator('[data-workspace-target="daily"]').click()
  page.locator('#dailyForm [data-choice=waking][data-choice-value="1"]').wait_for(timeout=15000)
  page.locator('#dailyForm [data-choice=waking][data-choice-value="1"]').click()
  page.locator('#dailyForm [data-choice=repeating][data-choice-value="1"]').click()
  page.locator('#dailyForm [data-choice=worryImpact][data-choice-value="0"]').click()
  assert page.locator('#dailyForm input[name=waking]').input_value()=='1', 'waking choice must remain selected'
  # Swipe snaps to one of three choices; tapping stays available.
  track=page.locator('#dailyForm [data-check-card=sleepOnset] .daily-choice-track')
  track.scroll_into_view_if_needed()
  box=track.bounding_box()
  assert 0<=box['y']<900, 'drag target must be inside visible Chrome viewport'
  page.mouse.move(box['x']+box['width']*.12,box['y']+box['height']*.5)
  page.mouse.down()
  page.mouse.move(box['x']+box['width']*.86,box['y']+box['height']*.5,steps=5)
  page.mouse.up()
  assert page.locator('#dailyForm input[name=sleepOnset]').input_value()=='2', ('swipe value',page.locator('#dailyForm input[name=sleepOnset]').input_value(), 'pressed',[x.get_attribute('data-choice-value') for x in page.locator('#dailyForm [data-choice=sleepOnset][aria-pressed=true]').all()], 'track',track.bounding_box())
  assert page.locator('#dailyForm input[name=waking]').input_value()=='1', 'other choice must not reset after dragging'
  page.locator('#dailyForm input[name=share]').check()
  page.locator('#dailyForm button[type=submit]').click()
  page.locator('#dailyDelete').wait_for(timeout=15000)
  assert daily and daily[-1]['shared'] and daily[-1]['waking']==1 and daily[-1]['sleepOnset']==2 and daily[-1]['repeating']==1 and daily[-1]['worryImpact']==0, ('daily payload',daily)
  assert daily[-1]['ticBother'] is None, 'unanswered optional tic item must stay unknown, not zero'
  page.locator('[data-workspace-target="history"]').click()
  assert not errors,('page errors',width,errors)
  page.close()
  # A totally new context/device sees server-synced record without previous IndexedDB.
  page=browser.new_page(viewport={'width':width,'height':900})
  init(page,'student');page.goto(url,wait_until='domcontentloaded',timeout=30000)
  page.locator('[data-workspace-target=history]').click()
  page.locator('.practice-cloud-record').first.wait_for(timeout=12000)
  assert '수정한 가상 기록' in page.locator('.practice-cloud-record').first.inner_text()
  page.close()
  read_notifications.clear() # Independent simulated clinician account per viewport.
  push_devices.clear()
  teacher=browser.new_page(viewport={'width':width,'height':900})
  teacher.add_init_script("""(()=>{
   const endpoint='https://fcm.googleapis.com/fcm/send/'+'Q'.repeat(100);
   let installed=false,active=false;
   const sub={endpoint,keys:{p256dh:'A'.repeat(87),auth:'B'.repeat(22)},toJSON(){return {endpoint,keys:this.keys}},unsubscribe:async()=>{active=false;return true}};
   const registration={pushManager:{getSubscription:async()=>active?sub:null,subscribe:async()=>{active=true;return sub}}};
   if(navigator.serviceWorker){
    Object.defineProperty(navigator.serviceWorker,'getRegistration',{configurable:true,value:async()=>installed?registration:null});
    Object.defineProperty(navigator.serviceWorker,'register',{configurable:true,value:async()=>{installed=true;return registration}});
   }
   if(window.Notification){
    Object.defineProperty(Notification,'requestPermission',{configurable:true,value:async()=> 'granted'});
    Object.defineProperty(Notification,'permission',{configurable:true,get:()=> 'granted'});
   }
  })();""")

  init(teacher,'therapist');teacher.goto(url,wait_until='domcontentloaded',timeout=30000)
  teacher.locator('[data-workspace-target="alerts"]').click()
  teacher.locator('#pushEnable').wait_for(state='visible',timeout=12000)
  teacher.locator('#pushEnable').click()
  teacher.locator('#pushDisable').wait_for(state='visible',timeout=12000)
  assert 'subscribe' in push_calls, 'must register device only after real button click'
  teacher.locator('#pushTest').click()
  teacher.locator('#toast').get_by_text('푸시 제공자에 테스트 메시지',exact=False).wait_for(timeout=12000)
  assert 'test' in push_calls, 'tester may send a generic test notification'
  teacher.locator('#pushDisable').click()
  teacher.locator('#pushEnable').wait_for(state='visible',timeout=10000)
  assert 'unsubscribe' in push_calls, 'disabling must revoke server-side endpoint'

  teacher.locator('#notificationList .notification-row').first.wait_for(timeout=10000)
  assert teacher.locator('#notificationCount').inner_text().find('1')>=0,'new shared record must be unread'
  assert '공유 기록' in teacher.locator('#notificationList').inner_text()
  teacher.locator('[data-notice-open]').click()
  teacher.locator('[data-workspace-view="inbox"]').wait_for(state='visible',timeout=15000)
  assert read_notifications,'inbox navigation must mark ONLY the selected notification as read'
  teacher.locator('[data-workspace-target="alerts"]').click()
  assert '미확인 0건' in teacher.locator('#notificationCount').inner_text()
  teacher.locator('[data-workspace-target="inbox"]').click()
  teacher.locator('#inboxResults .shared-clinician-record').first.wait_for(timeout=18000)
  assert teacher.locator('.shared-clinician-content').count()==1
  teacher.locator('[data-workspace-target="writingCalendar"]').click()
  assert teacher.locator('#writingCalendar .writing-summary').is_visible(), 'shared-only calendar accessible'
  assert teacher.locator('#writingCalendar .writing-summary strong').nth(1).inner_text().strip()=='1건', 'private copy cannot show in therapist calendar'
  teacher.locator('[data-workspace-target="inbox"]').click()
  assert '수정한 가상 기록' in teacher.locator('.shared-clinician-content').inner_text(), 'full shared text must be visible without a detail click'
  assert teacher.locator('.shared-clinician-content .saved-photo-grid img').count()==1, 'shared photo must be immediately visible'
  assert teacher.locator('.shared-clinician-content .sketch-record').count()==1, 'shared drawing must be immediately visible'
  expect(teacher.locator('.shared-clinician-content .saved-photo-grid img').first).to_have_js_property('naturalWidth',24,timeout=12000)

  # Therapist feedback is per shared record; students will see it on next visit.
  teacher.locator('[data-record-feedback]').first.wait_for(timeout=12000)
  teacher.locator('[data-record-feedback] select[name=reaction]').select_option('star')
  teacher.locator('[data-record-feedback] textarea[name=text]').fill('잘 읽었어. 다음에 이야기해 보자.')
  teacher.locator('[data-record-feedback] button[type=submit]').click()
  teacher.locator('[data-record-feedback] button[type=submit]').get_by_text('반응 수정하기').wait_for(timeout=15000)
  assert stored[0]['id'] in feedback and feedback[stored[0]['id']]['reaction']=='star'
  teacher.locator('[data-workspace-target="daily"]').click()
  teacher.locator('.daily-teacher-row').first.wait_for(timeout=12000)
  assert '1' in teacher.locator('.daily-teacher-row').first.inner_text()
  dates=teacher.evaluate("""async()=>{const mod=await import('./record-calendar.mjs');
   return [mod.writtenDay({createdAt:'2026-10-29T07:20:00Z',entry:{date:'2026-10-21'}}),
     mod.writtenDay({createdAt:'2026-10-29T07:20:00Z',entry:{date:'2026-10-25'}})]}""")
  assert dates==['2026-10-21','2026-10-25'],('calendar must index chosen dates',dates)

  teacher.locator('[data-workspace-target="inbox"]').click()
  teacher.locator('#filterKind').select_option('parent')
  assert teacher.locator('#inboxResults .shared-clinician-record').count()==0, 'author filter must work'
  teacher.locator('#filterKind').select_option('all')
  assert teacher.locator('#inboxResults .shared-clinician-record').count()==1
  before_refresh=len([x for x in api_calls if x==('practice-records','GET')])
  teacher.locator('.shared-clinician-content .saved-photo-grid img').first.evaluate("img=>{img.src=img.src.replace('token=test','token=expired')}")
  expect(teacher.locator('.shared-clinician-content .saved-photo-grid img').first).to_have_attribute('src',re.compile(r'token=test'),timeout=12000)
  assert len([x for x in api_calls if x==('practice-records','GET')])>before_refresh, 'expired signed photo URL must trigger an authorized re-read'
  assert teacher.locator('.shared-clinician-content .saved-photo-grid img').first.evaluate('img=>img.complete&&img.naturalWidth>0'), 'photo should recover after renewal'
  teacher.close()
  checks.append(f'{width}px practice save with drawing/photo, cross-device reload, therapist share, no clinical write')
  stored.clear();feedback.clear();daily.clear()
  # Real app integration: enabled students land on planner; private and shared
  # quick diaries use the existing practice-record API and history, not clinical records.
  quick=browser.new_page(viewport={'width':width,'height':900})
  init(quick,'student',planner_enabled=True)
  quick.goto(url,wait_until='domcontentloaded',timeout=30000)
  expect(quick.locator('[data-workspace-view="planner"]')).to_be_visible(timeout=20000)
  note=quick.locator('[data-lp-quick-note]')
  note.fill('가상 비공개 일기')
  quick.get_by_role('button',name='한 줄 일기 저장').click()
  expect(quick.locator('.lp-diary-status')).to_contain_text('나만 볼 수 있어요')
  expect(note).to_have_value('')
  assert len(stored)==1 and stored[0]['entry']['note']=='가상 비공개 일기' and stored[0]['shared'] is False
  note.fill('가상 공유 일기')
  quick.get_by_label('이 일기를 담당 치료사에게 공유').check()
  quick.get_by_role('button',name='한 줄 일기 저장').click()
  expect(quick.locator('.lp-diary-status')).to_contain_text('담당 치료사에게 공유했어요')
  assert len(stored)==2 and stored[1]['shared'] is True
  quick.locator('[data-workspace-target="history"]').click()
  expect(quick.locator('#recordsHere')).to_contain_text('가상 비공개 일기')
  expect(quick.locator('#recordsHere')).to_contain_text('가상 공유 일기')
  quick.close()
  reviewer=browser.new_page(viewport={'width':width,'height':900})
  init(reviewer,'therapist',planner_enabled=True)
  reviewer.goto(url,wait_until='domcontentloaded',timeout=30000)
  reviewer.locator('[data-workspace-target="planner"]').click(timeout=20000)
  reviewer.locator('#lifePlanner').get_by_label('담당 학생',exact=True).select_option(student)
  expect(reviewer.locator('.lp-shared-diaries')).to_contain_text('가상 공유 일기',timeout=15000)
  expect(reviewer.locator('.lp-shared-diaries')).not_to_contain_text('가상 비공개 일기')
  expect(reviewer.get_by_text('이 날짜에 공유된 생활기록이 없어요.')).to_be_visible()
  reviewer.close()
  checks.append(f'{width}px enabled planner first view, quick diary remote save and independent share')
  stored.clear();feedback.clear();daily.clear()
 assert not remote_clinical,('unexpected non-practice clinical POST',remote_clinical)
 browser.close()
srv.shutdown()
print(json.dumps({'status':'PASS','checks':checks},ensure_ascii=False))

