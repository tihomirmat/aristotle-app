import test from "node:test";
import assert from "node:assert/strict";
import { costs,readPrice,priceText,designPrice,withDesignPrice } from "../../src/lib/offerCosts.js";
const project={method:"hourly",hourly:"35",monthly:"3500",capacity:"100",hours:"25",material:"80",external:"0",other:"0",target:"30"};
test("955 € stroškov, marža, minimalna cena, popust",()=>{
  const r=costs(project,"1.500,00 €","0");
  assert.deepEqual([r.cost,r.gain,r.minimum,r.maxDiscount,r.meets],[95500,54500,136429,904,true]);
  assert.equal(r.margin.toFixed(2),"36.33");
  assert.equal(costs(project,"1500","9,04").meets,true);
  assert.equal(costs(project,"1500","9,05").meets,false);
  assert.equal(costs(project,"1500","10").net,135000);
  assert.equal(costs(project,"1500","10").gain,39500);
});
test("Mesečni in neposredni strošek ure",()=>{
  assert.deepEqual(costs(project,"1500","0"),costs({...project,method:"monthly"},"1500","0"));
  assert.equal(costs({...project,method:"monthly",monthly:"100",capacity:"3",hours:"3"},"","0").labour,10000);
  assert.equal(costs({...project,external:"100,01",other:"12.30"},"","0").cost,106731);
});
test("Zaokroževanje in izguba",()=>{
  const r=costs(project,"900","0");
  assert.equal(r.gain,-5500);
  assert.equal(r.maxDiscount,null);
  assert.equal(costs(project,"0","0").margin,null);
  assert.equal(costs(project,"1","100").net,0);
  assert.equal(costs(project,"1,01","50").net,50);
  assert.equal(costs(project,"1364,28","0").meets,false);
  assert.equal(costs(project,"1364,29","0").meets,true);
});
test("Ciljna marža in omejitve",()=>{
  for (const f of [{target:"100"},{target:"-1"},{hours:""},{hours:"0,001"},{method:"monthly",capacity:"0"},{other:"1e2"},{hourly:"-10"}]) assert.equal(costs({...project,...f},"1000","0"),null);
  for (const d of ["101","-2",""]) assert.equal(costs(project,"1000",d).net,null);
  for (const v of ["", "abc", "-1","1,5,0","123.5.0"]) assert.equal(readPrice(v),null);
  assert.equal(readPrice("1.500"),150000);
  assert.equal(readPrice("1500.55"),150055);
});
test("Izvoz izključno končne cene in zamenjava brez podvajanja",()=>{
  const price=costs(project,"1500","10").net;
  assert.equal(priceText(price),"1350,00");
  const extra=withDesignPrice("Rok 10 dni",price);
  assert.equal(extra,"Končna cena celotne ponudbe brez DDV po vseh popustih: 1350,00 EUR.\nRok 10 dni");
  const again=withDesignPrice(extra,136429);
  assert.equal(designPrice(again),"1364,29");
  assert.ok(!again.includes("1350"));
});
test("Meja popusta se ujema s ceno, zaokroženo na cent",()=>{
  for (const price of ["0,01","0,49","1500","1499,87","99999,17"]) {
    for(const material of ["0,01","12,45","955"]){
      const f={...project,material,hours:"0"};
      const {maxDiscount,minimum}=costs(f,price,"0");
      if(maxDiscount===null){assert.ok(readPrice(price)<minimum);continue;}
      assert.ok(costs(f,price,priceText(maxDiscount)).net>=minimum);
      if(maxDiscount<10000) assert.ok(costs(f,price,priceText(maxDiscount+1)).net<minimum);
    }
  }
});
