// Run against a production build. A local API fixture delays and deduplicates saves.
import {chromium} from "playwright-core";
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile, mkdtemp, rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join, extname} from "node:path";
import {fileURLToPath} from "node:url";
import {setTimeout as delay} from "node:timers/promises";

const dist=fileURLToPath(new URL("../node_modules/.cache/nextrep-test/",import.meta.url));
const profile=await mkdtemp(join(tmpdir(),"nextrep-restart-"));
const rows=new Map();
const meal={id:1,description:"Milk",kind:"drink",calories:120,protein:8,fat:4,carbs:12};
const workout={id:1,date:new Date().toLocaleDateString("sv-SE"),name:"Keyboard workout",exercises:[],total_sets:0,total_exercises:0};
let detailFails = true;
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,"http://localhost").pathname;
  try {
    if(path.startsWith("/api/v1/")){
      let data=[];
      if(req.method==="POST"){
        let raw="";for await(const chunk of req) raw+=chunk;
        const row=JSON.parse(raw);
        await delay(2000);
        if(!rows.has(row.client_id))rows.set(row.client_id,{...row,id:rows.size+1});
        data=rows.get(row.client_id);
      } else if(path.endsWith("/sessions/1")){
        if(detailFails){res.writeHead(503);res.end();return;}
        data=workout;
      } else if(path.includes("/previous/"))data=[{weight:20,reps:8,set_number:1}];
      else if(path.endsWith("/sessions/"))data=[workout];
      else if(path.endsWith("/exercises/"))data=[{id:1,name:"Squat",logging_mode:"weighted"}];
      else if(path.includes("/recommendation"))data=null;
      else if(path.endsWith("/auth/me"))data={username:"tester"};
      else if(path.endsWith("/meals/"))data={meals:[],week:[],recent:[],templates:[meal],measurements:[],goals:null,total_calories:0};
      res.setHeader("Content-Type","application/json");res.end(JSON.stringify(data));return;
    }
    const file=path==="/"?"index.html":path.slice(1);
    res.setHeader("Content-Type",({".html":"text/html",".js":"text/javascript",".css":"text/css"})[extname(file)]||"application/octet-stream");
    res.end(await readFile(join(dist,file)));
  }catch{res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const url="http://127.0.0.1:"+server.address().port;
const launch=()=>chromium.launchPersistentContext(profile,{executablePath:process.env.CHROME_BIN || undefined,viewport:{width:390,height:844},isMobile:true});
let ctx;
try{
  ctx=await launch();
  let page=ctx.pages()[0];
  await page.goto(url,{waitUntil:"domcontentloaded"});
  await page.evaluate(()=>{localStorage.setItem("nextrep_token","x."+btoa(JSON.stringify({sub:"1",exp:2100000000}))+".x");sessionStorage.setItem("workout:1","1")});
  await page.reload({waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  await page.getByRole("button",{name:"Retry",exact:true}).click({trial:true});
  detailFails=false;
  await page.getByRole("button",{name:"Retry",exact:true}).click();
  assert.equal(await page.getByRole("button",{name:"Exercise table",exact:true}).getAttribute("aria-pressed"),"true");
  await page.getByRole("button",{name:"Single set",exact:true}).click();
  await page.getByLabel("Exercise",{exact:true}).fill("Squat");
  await page.waitForFunction(()=>document.querySelector("#set-weight").value==="20" && document.querySelector("#set-measure").value==="8");
  await ctx.setOffline(true);
  const measures=[];
  for(let i=0;i<20;i++){
    if(i) await delay(550);
    assert.equal(await page.locator("#set-measure").inputValue(),"8");
    await page.getByRole("button",{name:"Add Set",exact:true}).focus();
    const start=performance.now();
    await page.keyboard.press("Enter");
    await page.waitForFunction(n=>document.querySelectorAll(".set-row").length===n,i+1);
    measures.push(performance.now()-start);
    if(!i){await page.keyboard.press("Enter");assert.equal(await page.locator(".set-row").count(),1);}
  }
  await ctx.close();ctx=await launch();await ctx.setOffline(true);
  page=ctx.pages()[0];await page.goto(url,{waitUntil:"domcontentloaded"});
  // A closed tab loses its selected workout. Reopen it from the cached session list.
  await page.locator(".set-row, .workout-open").first().waitFor();
  if (!(await page.locator(".set-row").count())) {
    await page.getByRole("button",{name:/Keyboard workout/i}).first().click();
  }
  await page.waitForFunction(()=>document.querySelectorAll(".set-row").length===20);
  await ctx.setOffline(false);
  await page.waitForFunction(()=>!document.querySelector(".set-row small"),null,{timeout:65000});
  assert.equal(rows.size,20);
  await page.getByRole("button",{name:/Menu/}).click();
  await page.getByRole("button",{name:"Meals",exact:true}).click();
  await page.getByText("Quick add · templates & recent meals").click();
  const mealTimes=[];
  for(let i=0;i<20;i++){
    const button=page.getByRole("button",{name:/Milk · 120/}).first();
    await button.focus();const start=performance.now();await page.keyboard.press("Enter");
    await page.waitForFunction(n=>document.querySelectorAll(".meal-row").length===n,i+1);
    mealTimes.push(performance.now()-start);
  }
  const percentile=a=>a.sort((a,b)=>a-b)[Math.ceil(a.length*.95)-1];
  for(const [name,samples] of [["set",measures],["meal",mealTimes]]){
    const p95=percentile(samples);console.log(name,"p95",Math.round(p95),"ms");assert.ok(p95<200);
  }
  await page.evaluate(() => {
    localStorage.setItem("nextrep:other:sessions", "[]");
    localStorage.setItem("workout-draft:1", JSON.stringify({name:"Unfinished"}));
  });
  await page.getByRole("button",{name:/Menu/}).click();
  await page.getByRole("button",{name:"Logout",exact:true}).click();
  assert.match(await page.getByRole("dialog").innerText(), /1 unfinished workout draft/);
  await page.getByRole("button",{name:"Cancel",exact:true}).click();
  assert.ok(await page.evaluate(()=>localStorage.getItem("workout-draft:1")));
  await page.getByRole("button",{name:/Menu/}).click();
  await page.getByRole("button",{name:"Logout",exact:true}).click();
  await page.getByRole("checkbox").check();
  assert.match(await page.getByRole("dialog").innerText(),/queued entr/);
  await page.getByRole("button",{name:"Clear and log out"}).click();
  assert.equal(await page.evaluate(()=>Object.keys(localStorage).some(k=>k.startsWith("nextrep:1:"))),false);
  assert.equal(await page.evaluate(()=>localStorage.getItem("workout-draft:1")),null);
  assert.equal(await page.evaluate(()=>localStorage.getItem("nextrep:other:sessions")),"[]");
}finally{await ctx?.close();server.closeAllConnections();server.close();await rm(profile,{recursive:true,force:true});}
