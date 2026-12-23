"use strict";
/* V4-only classroom collection. Historical/traditional melodies, newly encoded
   for the existing heart player. No third-party recording, lyrics, or accompaniment.
   Three familiar Korean titles reuse the studio's established melody/rhythm only.
   Rights/reference context:
   https://www.pdinfo.com/pd-music-genres/pd-children-songs.php
   https://www.flutetunes.com/tunes.php?id=116 (Hänschen klein)
   https://www.loc.gov/item/2023812429/ (Pierpont, 1857)
   https://www.kinderfestspiele.com/wp-content/uploads/2018/09/Blockfloetenheft-2022-Webversion.pdf (Cuckoo, Ode)
   https://abcnotation.com/tunePage?a=trillian.mit.edu%2F~jc%2Fmusic%2Fbook%2FEverydaySongBook%2F018_London_Bridge%2F0000
   https://abcnotation.com/tunePage?a=serpent.serpentpublications.org%2F~lconrad%2Fmusic%2Fallkeys%2Frow%2F0000
   https://portenotes.lacultureataporte.fr/composition/repertoire/au-clair-de-la-lune
   No modern arrangements or Korean lyric text reproduced. */
(function(){
 const pitch={C:"도",D:"레",E:"미",F:"파",G:"솔",A:"라",B:"시",c:"높은도",R:"쉼"};
 const entries=[
  [
    "plane",
    "비행기",
    88,
    4,
    4,
    "동요",
    "Mary Had a Little Lamb · 기존 울모아 악보의 리듬",
    "E1.5 D.5 C D|E E E2|D D D2|E G G2|E1.5 D.5 C D|E E E2|D D E D|C4"
  ],
  [
    "butterfly",
    "나비야",
    84,
    2,
    4,
    "동요",
    "Hänschen klein · 독일 전승 선율, 기존 울모아 악보의 리듬",
    "G.5 E.5 E|F.5 D.5 D|C.5 D.5 E.5 F.5|G.5 G.5 G|G.5 E.5 E.5 E.5|F.5 D.5 D|C.5 E.5 G.5 G.5|E.5 E.5 E|D.5 D.5 D.5 D.5|D.5 E.5 F|E.5 E.5 E.5 E.5|E.5 F.5 G|G.5 E.5 E|F.5 D.5 D|C.5 E.5 G.5 G.5|E.5 E.5 E"
  ],
  [
    "twinkle",
    "작은별",
    88,
    2,
    4,
    "동요",
    "Ah! vous dirai-je, maman · 프랑스 전승 선율",
    "C C|G G|A A|G2|F F|E E|D D|C2|G G|F F|E E|D2|G G|F F|E E|D2|C C|G G|A A|G2|F F|E E|D D|C2"
  ],
  [
    "hot-cross-buns",
    "뜨거운 빵 (Hot Cross Buns)",
    80,
    4,
    4,
    "동요",
    "영국 전승 동요",
    "E D C2|E D C2|C.5 C.5 C.5 C.5 D.5 D.5 D.5 D.5|E D C2"
  ],
  [
    "cuckoo",
    "뻐꾸기 (독일 민요)",
    84,
    3,
    4,
    "동요",
    "Kuckuck, Kuckuck, ruft's aus dem Wald · 독일 전승 선율",
    "G E R|G E R|D C D|C3|D D E|F D R|E E G|G E R|G E R|G E R|D C D|C3"
  ],
  [
    "frere-jacques",
    "프레르 자크 (쉬운 연주판)",
    88,
    4,
    4,
    "동요",
    "프랑스 전승 선율; 마지막 낮은 솔은 같은 이름의 높은 솔로 옥타브 이동",
    "C D E C|C D E C|E F G2|E F G2|G.5 A.5 G.5 F.5 E C|G.5 A.5 G.5 F.5 E C|C G C2|C G C2"
  ],
  [
    "london-bridge",
    "런던 다리",
    92,
    4,
    4,
    "동요",
    "London Bridge Is Falling Down · 영국 전승 선율, 일정한 박 연습판",
    "G A G F|E F G2|D E F2|E F G2|G A G F|E F G2|D2 G2|E C2 R"
  ],
  [
    "au-clair",
    "달빛 아래 (프랑스 민요)",
    84,
    4,
    4,
    "동요",
    "Au clair de la lune · F장조 이조, 온음계 6음",
    "F F F G|A2 G2|F A G G|F4|F F F G|A2 G2|F A G G|F4|G G G G|D2 D2|G F E D|C4|F F F G|A2 G2|F A G G|F4"
  ],
  [
    "old-macdonald",
    "올드 맥도널드 농장",
    92,
    4,
    4,
    "동요",
    "Old MacDonald Had a Farm · 전승 선율, F장조 교실용 리듬",
    "F F F C|D D C2|A A G G|F2 R C|F F F C|D D C2|A A G G|F2 R C.5 C.5|F F F C.5 C.5|F F F R|F.5 F.5 F F.5 F.5 F|F.5 F.5 F.5 F.5 F F|F F F C|D D C2|A A G G|F4"
  ],
  [
    "row-boat",
    "노를 저어요 (Row Your Boat)",
    82,
    6,
    8,
    "동요",
    "Row, Row, Row Your Boat · 6/8 원선율, 하트는 4분음표 길이",
    "C1.5 C1.5|C D.5 E1.5|E D.5 E F.5|G3|c.5 c.5 c.5 G.5 G.5 G.5|E.5 E.5 E.5 C.5 C.5 C.5|G F.5 E D.5|C3"
  ],
  [
    "ode-to-joy",
    "환희의 송가 · 주제",
    88,
    4,
    4,
    "캐럴·클래식",
    "Ludwig van Beethoven, Symphony No.9 (1824) · 첫 주제 두 구절",
    "E E F G|G F E D|C C D E|E1.5 D.5 D2|E E F G|G F E D|C C D E|D1.5 C.5 C2"
  ],
  [
    "jingle-bells",
    "징글벨 · 후렴",
    92,
    4,
    4,
    "캐럴·클래식",
    "James Lord Pierpont, 1857 · 익숙한 후렴의 교실용 리듬",
    "E E E2|E E E2|E G C1.5 D.5|E4|F F F F|F E E.5 E.5 E|D D E D|G4|E E E2|E E E2|E G C1.5 D.5|E4|F F F F|F E E.5 E.5 E|G G F D|C4"
  ]
];
 const scores=entries.map(([key,title,bpm,timeN,timeD,category,source,notation])=>{
  const meter=timeN*4/timeD,events=[],bars=[];
  let beat=0;
  notation.split("|").forEach((row,i)=>{
   const start=beat,barEvents=[];
   for(const token of row.trim().split(/\s+/)){
    const parsed=token.match(/^([CDEFGABcR])((?:\d+(?:\.\d+)?|\.\d+))?$/);
    if(!parsed)throw new Error(title+" : invalid note "+token);
    const dur=parsed[2]?Number(parsed[2]):1;
    if(!Number.isFinite(dur)||dur<=0)throw new Error(title+" : invalid duration");
    const event={id:events.length,bar:i,note:pitch[parsed[1]],dur,lyric:"",start:beat};
    barEvents.push(event);events.push(event);beat+=dur;
   }
   if(Math.abs(beat-start-meter)>1e-7)throw new Error(title+" : bar "+(i+1)+" has "+(beat-start)+" beats; expected "+meter);
   bars.push({index:i,start,end:beat,events:barEvents});
  });
  return {key:"v4-"+key,title,bpm,timeN,timeD,meter,beats:beat,events,bars,category,source};
 });
 window.__HEART_V4_EXTRA_SCORES__=Object.freeze(scores);
})();
