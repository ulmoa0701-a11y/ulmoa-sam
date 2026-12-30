/* 일단써봄 Web Push worker. NO caching auth tokens, records or private files. */
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('push',event=>{
 let msg={};try{msg=event.data?.json()||{};}catch{}
 const types=['student-daily','student-test','student-schedule','student-feedback','student-update'];
 const isStudent=types.includes(msg.kind);
 const route=msg.kind==='student-schedule'?'planner':msg.kind==='student-feedback'?'history':msg.kind==='student-update'?'update':isStudent?'student':'therapist';
 const safeSchedule=typeof msg.body==='string'&&msg.body.length<=220&&!/[\u0000-\u001f\u007f<>]/.test(msg.body)?msg.body:'지금 계획한 활동을 확인해 볼까?';
 const body=msg.kind==='student-schedule'?safeSchedule:
  msg.kind==='student-feedback'?'선생님의 새로운 코멘트나 반응이 도착했어. 내 기록에서 확인해 봐.':
  msg.kind==='student-update'?'새로운 일단써봄 업데이트가 있어. 앱을 다시 열어 봐!':
  msg.kind==='student-daily'?'오늘도 일단 써볼까?':
  msg.kind==='student-test'?'알림 연결이 완료됐어요.':
  msg.body==='공유 기록이 수정되었어요.'?'공유 기록이 수정되었어요.':
  msg.body==='푸시 알림이 연결되었어요.'?'푸시 알림이 연결되었어요.':
  '새로운 공유 기록이 도착했어요.';
 const scope=self.registration.scope;
 const tag=/^ildan-[a-f0-9]{24}$/.test(msg.tag||'')&&['planner','history','update'].includes(route)?msg.tag:
 isStudent?'ildan-'+msg.kind:(body==='푸시 알림이 연결되었어요.'?'ildan-test':'ildan-shared');
 event.waitUntil(self.registration.showNotification('일단써봄',{body,icon:new URL('app-icon-192.png',scope).href,badge:new URL('app-icon-192.png',scope).href,tag,renotify:false,data:{type:route}}));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{
  const kind=['student','planner','history','update'].includes(event.notification.data?.type)?event.notification.data.type:'therapist';
  const route=kind==='student'?'./?reminder=1':kind==='therapist'?'./?alerts=1':'./?studentAlert='+kind;
  const message=kind==='student'?'ildan-open-writing':kind==='therapist'?'ildan-open-alerts':'ildan-open-'+kind;
  const url=new URL(route,self.registration.scope).href;
  const tabs=await clients.matchAll({type:'window',includeUncontrolled:true});
  const existing=tabs.find(c=>c.url.startsWith(self.registration.scope));
  if(existing){await existing.focus();existing.postMessage({kind:message});return}
  await clients.openWindow(url);
 })());
});
