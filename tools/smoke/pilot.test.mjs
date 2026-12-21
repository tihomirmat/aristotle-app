import test from "node:test";
import assert from "node:assert/strict";
import jsQR from "jsqr";
import { estimate, reviewCode } from "../../src/lib/quickTools.js";
import { taskList, taskBucket } from "../../src/lib/taskList.js";

const line = (qty="1",price="50")=>({name:"Tisk",qty,price});
test("Izračun dveh storitev s popustom",()=>{
  const r = estimate([line("2","150"),line()],"10");
  assert.deepEqual([r.subtotal,r.saving,r.total],[35000,3500,31500]);
});
test("Decimalke in pol centa na postavko",()=>{
  assert.equal(estimate([line("0,5","0.01"),line("0.5","0,01")],"0").total,2);
  assert.equal(estimate([line("3","0,10")],"50,00").total,15);
});
test("Ničelna cena in polni popust",()=>{
  assert.equal(estimate([line("1","0")],"0").total,0);
  assert.equal(estimate([line()],"100").total,0);
});
test("Omejitve, neveljavne in prazne vrednosti",()=>{
  for (const bad of ["","-2","3.211","1e2","3,2.0","0x20","NaN","100001"]) {
    assert.equal(estimate([line("1",bad)],"0"),null);
    assert.equal(estimate([line(bad)],"0"),null);
    assert.equal(estimate([line()],bad),null);
  }
  for(const rows of [[],[line("0")],[{...line(),name:"  "}],Array(21).fill(line())]) assert.equal(estimate(rows,"0"),null);
  assert.equal(estimate([line()],"100.01"),null);
});
test("Največja vrednost ostane točna do centa",()=>{
  assert.equal(estimate(Array(20).fill(line("1000","100000")),"99,99").total,20000000);
});
test("QR zavrne manjkajoč cilj in tujo domeno",()=>{
  for(const url of [undefined,"","javascript:alert(1)","https://g.page.drug.si/r/test/review"]) assert.equal(reviewCode(url),null);
});
test("Neodvisno branje poti SVG s štirimi robnimi polji",()=>{
  const url = "https://g.page/r/primer_12/review";
  const {path,side} = reviewCode(url);
  const w = side * 8;
  const pixels = new Uint8ClampedArray(w*w*4).fill(255);
  for(const [,x,y] of path.matchAll(/M(\d+) (\d+)h1v1h-1z/g)){
    assert.ok(+x>=4 && +x<side-4 && +y>=4 && +y<side-4);
    for(let i=0;i<8;i++)for(let j=0;j<8;j++){
      const p=((+y*8+i)*w+(+x*8+j))*4;
      pixels.fill(0,p,p+3);
    }
  }
  assert.equal(jsQR(pixels,w,w).data,url);
});
for (const date of [new Date(2026,2,24,10),new Date(2026,9,20,10)]) {
  test("Sedem celih dni od "+date.toDateString(),()=>{
    const check = (d,h,m) => taskBucket({due_at:new Date(2026,date.getMonth(),date.getDate()+d,h,m).toISOString()},date);
    assert.equal(check(-1,23,59),"overdue");
    assert.equal(check(0,0,0),"today");
    assert.equal(check(1,0,0),"week");
    assert.equal(check(7,23,59),"week");
    assert.equal(check(8,0,0),"later");
    for(const due_at of [undefined,"bad"]) assert.equal(taskBucket({due_at},date),"later");
  });
}
test("Prednost, filtri in zgodovina zadnjih 14 dni",()=>{
  const now=new Date();
  const open=["low","normal","high"].map(priority=>({status:"open",priority,type:"call"}));
  const history=[-1,0,13,14,15].map(day=>({status:"done",type:"call",done_at:new Date(+now-day*86400000).toISOString()}));
  const all=[...open,...history,{...history[1],type:"email"},{...open[2],type:"email"}];
  const r=taskList(all,"call",now);
  assert.deepEqual(r.groups.later,open.slice().reverse());
  assert.deepEqual(r.done,history.slice(1,3));
  assert.equal(taskList(all,"email",now).open.length,1);
  assert.equal(taskList(all,"all",now).done.length,3);
  assert.equal(taskList(all,"other",now).open.length,0);
});
