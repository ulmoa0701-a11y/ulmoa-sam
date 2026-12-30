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
let state={rows:[{id:'p1',time:'09:00',name:'기상',optional:false},{id:'p2',time:'11:00',name:'공부',optional:false},{id:'p3',time:'16:00',name:'운동',optional:false},{id:'p4',time:'21:00',name:'일기 쓰기',optional:false}], days:{}, weekdays:{}, revision:1, enabled:true};
const copy=x=>JSON.parse(JSON.stringify(x));
window.state=state; window.diaries=[];
const api=async(path,opts={})=>{
 if(opts.method==='POST'){
   const b=opts.body;
   if(window.failNext){window.failNext=false;throw new Error('모의 연결 오류')}
   if(path==='practice-planner-day'){const revision=b.revision+1;state.days[b.day]={day:b.day,...copy(b.data),revision,shared:b.shared};return {revision,shared:b.shared}}
   if(path==='practice-planner-template'){state.rows=copy(b.rows);state.weekdays=copy(b.weekdays||{});return {revision:++state.revision}}
   if(path==='practice-planner-enable'){state.enabled=b.enabled;return {enabled:b.enabled}}
 }
 const params=new URLSearchParams(path.split('?')[1]); const teacher=params.has('studentId');
 return {enabled:state.enabled,rows:teacher?[]:copy(state.rows),weekdays:teacher?{}:copy(state.weekdays),templateRevision:state.revision,days:Object.values(state.days).filter(r=>r.day>=params.get('from')&&r.day<=params.get('to')&&(!teacher||r.shared)).map(copy)};
};
window.remount=role=>mountLifePlanner(document.querySelector('#root'),{role,students:[{id:'s1',nickname:'가상 학생'}],api,toast:()=>{},onDiary:(choices,review)=>{window.diaryOpened=true;window.diaryChoices=choices;window.diaryReview=review},onCoding:()=>{window.codingOpened=true},onQuickDiary:window.useQuickDiary?async value=>{if(window.failDiary){window.failDiary=false;throw Error('가상 저장 오류')}window.diaries.push(copy(value))}:undefined,onSharedDiaries:window.useQuickDiary?async(id,day)=>window.diaries.filter(x=>x.day===day&&x.share).map(x=>({note:x.note,time:'21:00'})):undefined});
await window.remount('student');
</script></html>'''
            self.send_response(200);self.send_header("Content-Type","text/html; charset=utf-8");self.end_headers();self.wfile.write(html.encode());return
        if self.path == '/alert-harness':
            html = """<!doctype html><html lang="ko"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/life-planner.css"><main id="root"></main><script type="module">
import {setupStudentAlerts,syncPlannerAlerts} from '/student-alerts.mjs';
const copy=x=>JSON.parse(JSON.stringify(x));
window.plan={enabled:true,rows:[{id:'p1',time:'09:00',name:'기상',optional:false}],weekdays:{'2':[{id:'p1',time:'10:30',name:'코딩',optional:false}]}};
window.cfg={scheduleEnabled:false,feedbackEnabled:false,updateEnabled:false,showDetails:false,rules:[],history:[],deviceReady:true,updatedAt:null};
const api=async(path,opts={})=>{
 if(path.startsWith('practice-planner'))return copy(window.plan);
 if(opts.method==='POST'){window.cfg={...window.cfg,...copy(opts.body),updatedAt:'2026-12-30T00:00:00Z'};return {ok:true}}
 return copy(window.cfg)
};
window.sync=()=>syncPlannerAlerts(api,window.plan);
window.mount=()=>setupStudentAlerts({slot:document.querySelector('#root'),api,toast:()=>{}});
await window.mount();
</script></html>"""
            self.send_response(200);self.send_header("Content-Type","text/html; charset=utf-8");self.end_headers();self.wfile.write(html.encode());return
        super().do_GET()

def check(page):
    page.clock.set_fixed_time(__import__("datetime").datetime(2026,12,28,3,0,tzinfo=__import__("datetime").timezone.utc))
    page.goto(url)
    expect(page.get_by_role("heading",name="나의 생활계획표")).to_be_visible()
    expect(page.get_by_role("heading",name="기상",exact=True)).to_be_visible()
    page.get_by_role("button",name="일기 쓰러 가기").click()
    assert page.evaluate("window.diaryOpened === true")
    expect(page.get_by_text("원래 계획",exact=True)).to_be_visible()
    expect(page.get_by_role("heading",name="오늘의 프로젝트")).to_be_visible()
    page.get_by_text("작게 시작하기 · 타이머 (선택)",exact=True).click()
    page.get_by_label("집중 시간").select_option("10")
    expect(page.locator("[data-lp-timer]")).to_have_text("10:00")
    page.get_by_role("button",name="시작",exact=True).click()
    page.get_by_role("button",name="잠시 멈추기").click()
    page.get_by_role("button",name="초기화",exact=True).click()
    expect(page.locator("[data-lp-timer]")).to_have_text("10:00")
    assert page.evaluate("Object.keys(window.state.days).length===0")
    page.get_by_role("button",name="코딩 실험실 열기").click()
    assert page.evaluate("window.codingOpened === true")

    # The previous Sunday must load even on a Monday.
    page.evaluate("""()=>{window.state.days['2026-12-27']={day:'2026-12-27',rows:window.state.rows,records:{},extras:[],review:{focusId:'p2',strategy:'prepare'},revision:1,shared:false};return window.remount('student')}""")
    expect(page.get_by_text("어제 내가 선택한 전략")).to_be_visible()
    expect(page.get_by_text("공부 할 때 → 필요한 물건 먼저 준비하기")).to_be_visible()
    page.get_by_text("PLAN · 오늘 핵심 목표 고르기 (선택)",exact=True).click()
    for label in ["핵심 목표 기상 09:00","핵심 목표 공부 11:00","핵심 목표 운동 16:00"]:
        page.get_by_label(label,exact=True).check()
    page.get_by_label("핵심 목표 일기 쓰기 21:00",exact=True).click()
    expect(page.get_by_label("핵심 목표 일기 쓰기 21:00",exact=True)).not_to_be_checked()
    page.get_by_role("button",name="핵심 목표 저장",exact=True).click()
    expect(page.get_by_text("오늘 핵심: 기상 · 공부 · 운동")).to_be_visible()
    assert page.evaluate("window.state.days['2026-12-28'].focusIds.length===3")
    page.get_by_role("button",name="핵심 목표만 보기").click()
    expect(page.get_by_role("heading",name="일기 쓰기",exact=True)).to_have_count(0)
    page.get_by_role("button",name="전체 시간표 보기").click()
    expect(page.get_by_role("heading",name="일기 쓰기",exact=True)).to_be_visible()
    # Quick mode compresses recorded rows without changing row order.
    page.get_by_label("기상 계획대로 했어요",exact=True).click()
    expect(page.locator(".lp-compact-row").filter(has=page.get_by_role("heading",name="기상",exact=True))).to_be_visible()
    page.get_by_role("button",name="자세히 보기",exact=True).click()
    expect(page.get_by_label("기상 계획대로 했어요",exact=True)).to_be_checked()
    expect(page.get_by_text("실제로 한 활동",exact=True)).to_be_visible()

    wake=page.get_by_label("기상 계획대로 했어요",exact=True)
    wake.check()
    expect(page.get_by_text("서버에 저장했어요.")).to_be_visible()
    expect(wake).to_be_checked()
    page.evaluate("window.failNext=true")
    wake.click()
    expect(page.get_by_text("저장되지 않았어요.",exact=False)).to_be_visible()
    expect(wake).to_be_checked()
    wake.click()
    expect(wake).not_to_be_checked()
    wake.click()
    expect(wake).to_be_checked()
    page.get_by_label("공부 실제 활동 선택",exact=True).select_option("move")
    dlg=page.locator("dialog[open]")
    expect(dlg.get_by_label("실제 활동")).to_have_value("공부")
    dlg.get_by_label("실제 시간").fill("14:00")
    dlg.get_by_role("button",name="저장",exact=True).click()
    expect(page.get_by_text("실제: 14:00 · 공부")).to_be_visible()
    page.get_by_label("운동 실제 활동 선택",exact=True).select_option("activity:산책")
    dlg=page.locator("dialog[open]")
    expect(dlg.get_by_label("실제 활동")).to_have_value("산책")
    page.evaluate("window.failNext=true")
    dlg.get_by_role("button",name="저장",exact=True).click()
    expect(dlg.get_by_role("alert")).to_contain_text("저장하지 못했어요")
    expect(dlg.get_by_label("실제 활동")).to_have_value("산책")
    dlg.get_by_role("button",name="저장",exact=True).click()
    expect(page.get_by_text("실제: 16:00 · 산책")).to_be_visible()
    diary=page.locator(".lp-plan-row").filter(has=page.get_by_role("heading",name="일기 쓰기",exact=True))
    diary.get_by_role("button",name="직접 쓰기",exact=True).click()
    dlg=page.locator("dialog[open]")
    dlg.get_by_label("실제 활동").fill("가족과 대화")
    dlg.get_by_label("실제 시간").fill("20:40")
    dlg.get_by_role("button",name="저장",exact=True).click()
    expect(page.get_by_text("실제: 20:40 · 가족과 대화")).to_be_visible()
    page.get_by_label("일기 쓰기 실제 활동 선택",exact=True).select_option("rest")
    expect(diary.get_by_text("– 오늘은 쉬었어요",exact=True)).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+2"), "day layout overflows"
    page.get_by_role("button",name="＋ 활동 추가").click()
    dlg=page.locator("dialog[open]");dlg.get_by_label("실제 시간").fill("18:00");dlg.get_by_label("실제 활동").fill("독서");dlg.get_by_role("button",name="저장",exact=True).click()
    expect(page.get_by_role("heading",name="독서")).to_be_visible()
    page.get_by_role("button",name="일기 쓰러 가기").click()
    assert page.evaluate("window.diaryChoices.includes('산책') && window.diaryChoices.includes('독서') && !window.diaryChoices.includes('일기 쓰기')")
    page.get_by_label("운동 실제 활동 선택",exact=True).select_option("unknown")
    dlg=page.locator("dialog[open]")
    expect(dlg.get_by_label("실제 시간")).to_be_hidden()
    dlg.get_by_label("실제 활동").fill("코딩")
    dlg.get_by_role("button",name="저장",exact=True).click()
    expect(page.get_by_text("실제: 시간 미기록 · 코딩")).to_be_visible()
    page.get_by_text("REVIEW · 하루 돌아보기 (선택)",exact=True).click()
    page.get_by_label("어떤 활동을 돌아볼까?").select_option("p2")
    page.get_by_label("그때 어떤 상황이었어?").select_option("changed")
    page.get_by_label("다음에는 어떻게 해 볼까?").select_option("small")
    expect(page.get_by_text("IF 11:00 공부 할 때 → THEN 5분만 먼저 해 보기")).to_be_visible()
    page.get_by_role("button",name="저장하고 일기 이어 쓰기").click()
    page.wait_for_function("window.diaryReview?.includes('다음 시도: 5분만 먼저 해 보기')")
    expect(page.get_by_text("서버에 저장했어요.")).to_be_visible()
    day=page.locator("input[type=date]").input_value()
    assert page.evaluate("d=>window.state.days[d].review.strategy==='small'",day)
    page.get_by_role("button",name="기본 계획 수정").click()
    page.get_by_text("여러 줄로 직접 입력 (선택)",exact=True).click();page.locator("textarea").fill("10:00 일어나기\n14:00 공부 (선택)")
    page.get_by_role("button",name="기본 계획 저장").click()
    expect(page.get_by_role("heading",name="기상",exact=True)).to_be_visible()
    page.get_by_role("button",name="›",exact=True).click()
    expect(page.get_by_role("heading",name="일어나기",exact=True)).to_be_visible()
    page.get_by_role("button",name="기본 계획 수정").click()
    page.get_by_label("계획 적용 요일").select_option("2")
    page.get_by_text("여러 줄로 직접 입력 (선택)",exact=True).click();page.locator("textarea").fill("10:30 코딩\n16:00 산책")
    page.get_by_role("button",name="기본 계획 저장").click()
    expect(page.get_by_role("heading",name="코딩",exact=True)).to_be_visible()
    assert page.evaluate("window.state.rows[0].name==='일어나기' && window.state.weekdays['2'][0].name==='코딩'")
    page.get_by_role("button",name="›",exact=True).click()
    expect(page.get_by_role("heading",name="일어나기",exact=True)).to_be_visible()
    page.locator("input[type=date]").fill(day)
    expect(page.get_by_role("heading",name="기상",exact=True)).to_be_visible()
    page.get_by_role("button",name="주간 시간표").click()
    expect(page.locator(".lp-week-scroll table")).to_be_visible()
    expect(page.get_by_role("heading",name="나만의 프로젝트 로그")).to_be_visible()
    expect(page.get_by_text("최근 선택한 다음 시도: 5분만 먼저 해 보기")).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+2"), "page overflows"
    page.get_by_role("button",name="오늘 기록").click()
    page.get_by_label("이 날짜 기록을 담당 치료사에게 공유").check()
    expect(page.get_by_text("서버에 저장했어요.")).to_be_visible()
    page.evaluate("window.remount('therapist')")
    page.get_by_label("담당 학생").select_option("s1")
    expect(page.get_by_text("실제: 14:00 · 공부")).to_be_visible()
    assert page.get_by_role("button",name="기록 수정").count()==0
    expect(page.get_by_text("다음 시도: 5분만 먼저 해 보기",exact=True)).to_be_visible()
    expect(page.get_by_text("학생이 고른 핵심 목표: 기상 · 공부 · 운동")).to_be_visible()
    page.get_by_role("button",name="주간 시간표").click()
    expect(page.get_by_role("heading",name="공유된 기록 요약")).to_be_visible()
    page.evaluate("window.remount('student')")
    page.get_by_label("이 날짜 기록을 담당 치료사에게 공유").uncheck()
    expect(page.get_by_text("서버에 저장했어요.")).to_be_visible()
    page.evaluate("window.remount('therapist')")
    page.get_by_label("담당 학생").select_option("s1")
    expect(page.get_by_text("이 날짜에 공유된 생활기록이 없어요.")).to_be_visible()
    assert page.get_by_text("실제: 14:00 · 공부").count()==0

def check_quick(page):
    page.clock.set_fixed_time(__import__("datetime").datetime(2026,12,28,3,0,tzinfo=__import__("datetime").timezone.utc))
    page.goto(url)
    page.evaluate("window.useQuickDiary=true;window.remount('student')")
    expect(page.get_by_role('heading',name='오늘 한 줄 일기')).to_be_visible()
    d=page.locator('[data-lp-quick-note]')
    d.fill('가상 일기')
    page.evaluate("window.unchangedRow=document.querySelector('[data-lp-row=p2]')")
    page.get_by_label("기상 계획대로 했어요",exact=True).click()
    expect(page.locator('[data-lp-summary]')).to_contain_text('기록 1 / 4개')
    expect(page.get_by_label("기상 계획대로 했어요",exact=True)).to_be_checked()
    page.get_by_label("기상 계획대로 했어요",exact=True).click()
    expect(page.locator('[data-lp-summary]')).to_contain_text('기록 0 / 4개')
    expect(page.get_by_label("기상 계획대로 했어요",exact=True)).not_to_be_checked()
    page.get_by_label("기상 계획대로 했어요",exact=True).click()
    expect(page.locator('[data-lp-summary]')).to_contain_text('기록 1 / 4개')
    assert page.evaluate("window.unchangedRow===document.querySelector('[data-lp-row=p2]')")
    expect(d).to_have_value('가상 일기')
    page.locator('[data-lp-quick-choices]').get_by_role('button',name='기상',exact=True).click()
    expect(d).to_have_value('가상 일기\n한 일: 기상')
    page.get_by_label('운동 오늘은 쉬었어요',exact=True).click()
    expect(page.locator('[data-lp-summary]')).to_contain_text('기록 2 / 4개')
    expect(d).to_have_value('가상 일기\n한 일: 기상')
    expect(page.get_by_label('이 일기를 담당 치료사에게 공유')).not_to_be_checked()
    page.evaluate("window.failDiary=true")
    page.get_by_role('button',name='한 줄 일기 저장').click()
    expect(page.locator('.lp-diary-status')).to_contain_text('저장이 확인되지 않았어요')
    expect(d).to_have_value('가상 일기\n한 일: 기상')
    page.get_by_role('button',name='한 줄 일기 저장').click()
    expect(page.locator('.lp-diary-status')).to_contain_text('나만 볼 수 있어요')
    expect(d).to_have_value('')
    assert page.evaluate("window.diaries.length===1 && !window.diaries[0].share")
    d.fill('가상 공유 일기')
    page.get_by_label('이 일기를 담당 치료사에게 공유').check()
    page.get_by_role('button',name='한 줄 일기 저장').click()
    expect(page.locator('.lp-diary-status')).to_contain_text('치료사에게 공유했어요')
    expect(page.get_by_label('이 날짜 기록을 담당 치료사에게 공유')).not_to_be_checked()
    assert page.evaluate("window.diaries.length===2 && window.diaries[1].share")
    page.get_by_role('button',name='기본 계획 수정').click()
    first=page.locator('.lp-template-row').first
    first.get_by_label('시간').fill('10:00')
    first.get_by_label('활동').fill('새로운 기상')
    page.get_by_role('button',name='기본 계획 저장').click()
    expect(page.get_by_role('heading',name='기상',exact=True)).to_be_visible()
    page.get_by_role('button',name='›',exact=True).click()
    expect(page.get_by_role('heading',name='새로운 기상',exact=True)).to_be_visible()
    page.get_by_role('button',name='오늘',exact=True).click()
    expect(page.get_by_role('heading',name='기상',exact=True)).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+2")
    page.evaluate("window.remount('therapist')")
    page.get_by_label("담당 학생").select_option("s1")
    expect(page.get_by_text('이 날짜에 공유된 생활기록이 없어요.')).to_be_visible()
    expect(page.get_by_text('가상 공유 일기',exact=True)).to_be_visible()
    expect(page.get_by_text('가상 일기',exact=True)).to_have_count(0)

def check_alerts(page):
    page.goto(url.replace('/qa-harness','/alert-harness'))
    expect(page.get_by_role('heading',name='시간표·댓글·업데이트 알림')).to_be_visible()
    page.get_by_role('button',name='생활계획표에서 가져오기').click()
    page.get_by_role('button',name='화 1개',exact=True).click()
    card=page.locator('.sa-rule').first
    expect(card.get_by_label('시간',exact=True)).to_have_value('10:30')
    expect(card.get_by_label('활동',exact=True)).to_have_value('코딩')
    card.get_by_label('나에게 들려줄 문구').fill('코딩 5분만 시작해 볼까?')
    page.get_by_label('시간표 알림',exact=False).first.check()
    page.get_by_label('선생님 코멘트 알림',exact=False).check()
    page.get_by_label('업데이트 알림',exact=False).check()
    page.get_by_label('알림에 시간·활동·내 문구 표시',exact=False).click()
    expect(page.locator('.sa-preview').first).to_contain_text('10:30 · 코딩')
    page.once('dialog',lambda dlg:dlg.accept())
    page.get_by_role('button',name='알림 설정 저장').click()
    expect(page.get_by_text('서버에 알림 설정을 저장했어.',exact=False)).to_be_visible()
    assert page.evaluate("window.cfg.feedbackEnabled && window.cfg.updateEnabled && window.cfg.rules.find(x=>x.day===2).message==='코딩 5분만 시작해 볼까?'")
    page.evaluate("async()=>{window.plan.weekdays['2'][0].time='11:00';await window.sync();await window.mount()}")
    page.get_by_role('button',name='화 1개',exact=True).click()
    expect(page.locator('.sa-rule').first.get_by_label('시간',exact=True)).to_have_value('11:00')
    expect(page.locator('.sa-rule').first.get_by_label('나에게 들려줄 문구')).to_have_value('코딩 5분만 시작해 볼까?')
    page.get_by_role('button',name='＋ 화요일 알림 추가',exact=True).click()
    manual=page.locator('.sa-rule').first
    manual.get_by_label('활동',exact=True).fill('책 읽기')
    manual.get_by_label('시간',exact=True).fill('08:30')
    manual.get_by_label('나에게 들려줄 문구').fill('책 한 장만 읽어볼까?')
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+2")
    page.once('dialog',lambda dlg:dlg.accept())
    page.get_by_role('button',name='알림 설정 저장').click()
    expect(page.get_by_text('서버에 알림 설정을 저장했어.',exact=False)).to_be_visible()
    assert page.evaluate("window.cfg.rules.some(x=>x.source===null && x.activity==='책 읽기')")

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
            check_quick(page)
            check_alerts(page)
            assert not errors,errors
            page.close()
        browser.close()
    server.shutdown()
    print("PASS: desktop/mobile plan vs actual, direct checkbox, candidates, custom entry, time change, rest, save failure, date history and explicit sharing; fast row updates, quick diary, draft retention and independent sharing")

