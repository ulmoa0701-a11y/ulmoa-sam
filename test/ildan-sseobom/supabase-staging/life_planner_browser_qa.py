"""Local synthetic QA; never connects to accounts, existing records, or Supabase."""
import json, os, threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parent
class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*a,**kw): super().__init__(*a,directory=str(ROOT),**kw)
    def do_GET(self):
        if self.path == '/qa-harness':
            html = '''<!doctype html><html lang="ko"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/life-planner.css"><main id="root"></main><script type="module">
import {mountLifePlanner} from '/life-planner.mjs';
let state={rows:[{id:'p1',time:'09:00',name:'기상',optional:false},{id:'p2',time:'11:00',name:'공부',optional:false},{id:'p3',time:'16:00',name:'운동',optional:false},{id:'p4',time:'21:00',name:'일기 쓰기',optional:false}], days:{}, revision:1, enabled:true};
const copy=x=>JSON.parse(JSON.stringify(x));
window.state=state;
const api=async(path,opts={})=>{
 if(opts.method==='POST'){
   const b=opts.body;
   if(window.failNext){window.failNext=false;throw new Error('모의 연결 오류')}
   if(path==='practice-planner-day'){const revision=b.revision+1;state.days[b.day]={day:b.day,...copy(b.data),revision,shared:b.shared};return {revision,shared:b.shared}}
   if(path==='practice-planner-template'){state.rows=copy(b.rows);return {revision:++state.revision}}
   if(path==='practice-planner-enable'){state.enabled=b.enabled;return {enabled:b.enabled}}
 }
 const params=new URLSearchParams(path.split('?')[1]); const teacher=params.has('studentId');
 return {enabled:state.enabled,rows:teacher?[]:copy(state.rows),templateRevision:state.revision,days:Object.values(state.days).filter(r=>r.day>=params.get('from')&&r.day<=params.get('to')&&(!teacher||r.shared)).map(copy)};
};
window.remount=role=>mountLifePlanner(document.querySelector('#root'),{role,students:[{id:'s1',nickname:'가상 학생'}],api,toast:()=>{},onDiary:()=>{window.diaryOpened=true}});
await window.remount('student');
</script></html>'''
            self.send_response(200);self.send_header("Content-Type","text/html; charset=utf-8");self.end_headers();self.wfile.write(html.encode());return
        super().do_GET()

def check(page):
    page.goto(url)
    expect(page.get_by_role("heading",name="나의 생활계획표")).to_be_visible()
    expect(page.get_by_role("heading",name="기상",exact=True)).to_be_visible()
    page.get_by_role("button",name="일기 쓰러 가기").click()
    assert page.evaluate("window.diaryOpened === true")
    page.get_by_role("button",name="✓ 계획대로").first.click()
    expect(page.get_by_text("서버에 저장했어요.")).to_be_visible()
    page.locator('.lp-row').filter(has_text="공부").get_by_role("button",name="다르게 했어요").click()
    dlg=page.locator("dialog")
    dlg.get_by_label("어떻게 했나요?").select_option("moved")
    dlg.get_by_label("실제 시간").fill("14:00")
    dlg.get_by_role("button",name="저장",exact=True).click()
    expect(page.get_by_text("실제: 14:00 · 공부")).to_be_visible()
    page.locator('.lp-row').filter(has_text="운동").get_by_role("button",name="다르게 했어요").click()
    dlg=page.locator("dialog")
    dlg.get_by_label("어떻게 했나요?").select_option("changed")
    dlg.get_by_label("실제 활동").fill("산책")
    page.evaluate("window.failNext=true")
    dlg.get_by_role("button",name="저장",exact=True).click()
    expect(dlg.get_by_role("alert")).to_contain_text("저장하지 못했어요")
    expect(dlg.get_by_label("실제 활동")).to_have_value("산책")
    dlg.get_by_role("button",name="저장",exact=True).click()
    expect(page.get_by_text("실제: 16:00 · 산책")).to_be_visible()
    page.get_by_role("button",name="＋ 활동 추가").click()
    dlg=page.locator("dialog");dlg.get_by_label("실제 시간").fill("18:00");dlg.get_by_label("실제 활동").fill("독서");dlg.get_by_role("button",name="저장",exact=True).click()
    expect(page.get_by_role("heading",name="독서")).to_be_visible()
    day=page.locator("input[type=date]").input_value()
    page.get_by_role("button",name="기본 계획 수정").click()
    page.locator("textarea").fill("10:00 일어나기\n14:00 공부 (선택)")
    page.get_by_role("button",name="기본 계획 저장").click()
    expect(page.get_by_role("heading",name="기상",exact=True)).to_be_visible()
    page.get_by_role("button",name="›",exact=True).click()
    expect(page.get_by_role("heading",name="일어나기",exact=True)).to_be_visible()
    page.locator("input[type=date]").fill(day)
    expect(page.get_by_role("heading",name="기상",exact=True)).to_be_visible()
    page.get_by_role("button",name="주간 시간표").click()
    expect(page.locator(".lp-week-scroll table")).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+2"), "page overflows"
    page.get_by_role("button",name="오늘 기록").click()
    page.get_by_label("이 날짜 기록을 담당 치료사에게 공유").check()
    expect(page.get_by_text("서버에 저장했어요.")).to_be_visible()
    page.evaluate("window.remount('therapist')")
    page.get_by_label("담당 학생").select_option("s1")
    expect(page.get_by_text("실제: 14:00 · 공부")).to_be_visible()
    assert page.get_by_role("button",name="기록 수정").count()==0
    page.evaluate("window.remount('student')")
    page.get_by_label("이 날짜 기록을 담당 치료사에게 공유").uncheck()
    expect(page.get_by_text("서버에 저장했어요.")).to_be_visible()
    page.evaluate("window.remount('therapist')")
    page.get_by_label("담당 학생").select_option("s1")
    expect(page.get_by_text("이 날짜에 공유된 생활기록이 없어요.")).to_be_visible()
    assert page.get_by_text("실제: 14:00 · 공부").count()==0

if __name__=="__main__":
    server=ThreadingHTTPServer(("127.0.0.1",0),Handler)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    url=f"http://127.0.0.1:{server.server_port}/qa-harness"
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get("CHROME_BIN","/usr/bin/google-chrome"),args=["--no-sandbox"])
        for width,height in [(1280,800),(390,844)]:
            page=browser.new_page(viewport={"width":width,"height":height})
            errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
            check(page)
            assert not errors,errors
            page.close()
        browser.close()
    server.shutdown()
    print("PASS: synthetic desktop and mobile planner, save failure, history preservation and explicit sharing")
