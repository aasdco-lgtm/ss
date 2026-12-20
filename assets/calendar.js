/* No external dependencies: Gregorian ISO is stored, Jalali shown. */
(function(){
 'use strict';
 const en = new Intl.DateTimeFormat('en-US-u-ca-persian',{year:'numeric',month:'numeric',day:'numeric',timeZone:'UTC'});
 const faDigits = s=>String(s).replace(/[0-9]/g,c=>'۰۱۲۳۴۵۶۷۸۹'[+c]);
 const latin = s=>String(s).replace(/[۰-۹]/g,c=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٠-٩]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)));
 function parseDate(v){ if(!v)return new Date(); let s=String(v).slice(0,10); let d=new Date(s+'T12:00:00Z'); return isNaN(+d)?new Date():d; }
 function toJalali(value){const p=Object.fromEntries(en.formatToParts(parseDate(value)).filter(x=>['year','month','day'].includes(x.type)).map(x=>[x.type,Number(latin(x.value))]));return {y:p.year,m:p.month,d:p.day};}
 function pKey(o){return o.y*10000+o.m*100+o.d;}
 function fromJalali(y,m,d){const target=y*10000+m*100+d;let lo=Date.UTC(y+620,0,1)/86400000,hi=Date.UTC(y+623,0,1)/86400000;
  for(let i=0;i<12;i++){let md=Math.floor((lo+hi)/2);const q=new Date(md*86400000).toISOString().slice(0,10);if(pKey(toJalali(q))<target)lo=md+1;else hi=md;}
  return new Date(lo*86400000).toISOString().slice(0,10);
 }
 function fmt(v){if(!v)return 'انتخاب تاریخ';const j=toJalali(v);return faDigits(j.y+'/'+String(j.m).padStart(2,'0')+'/'+String(j.d).padStart(2,'0'));}
 function monthLength(y,m){let a=new Date(fromJalali(y,m,1)+'T12:00:00Z');let b=new Date(fromJalali(m===12?y+1:y,m===12?1:m+1,1)+'T12:00:00Z');return Math.round((b-a)/86400000);}
 const months=['فروردین','اردیبهشت','خرداد','تیر','مرداد','شهریور','مهر','آبان','آذر','دی','بهمن','اسفند'];
 let selected=null,cy=0,cm=0,openFor=null;
 function draw(){let wrap=document.getElementById('jalali-pop');if(!wrap)return;
  let first=fromJalali(cy,cm,1),wd=(new Date(first+'T12:00:00Z').getUTCDay()+1)%7,days=monthLength(cy,cm),today=new Date().toISOString().slice(0,10);
  let html='<div class="cal-head"><button type="button" data-cal="prev" aria-label="ماه قبل">‹</button><b>'+months[cm-1]+' '+faDigits(cy)+'</b><button type="button" data-cal="next" aria-label="ماه بعد">›</button></div><div class="cal-days">';
  ['ش','ی','د','س','چ','پ','ج'].forEach(x=>html+='<span class="cal-week">'+x+'</span>');
  for(let x=0;x<wd;x++)html+='<span></span>';
  for(let day=1;day<=days;day++){let iso=fromJalali(cy,cm,day);html+='<button type="button" class="cal-day '+(iso===today?'today ':'')+(iso===selected?'active':'')+'" data-cal-date="'+iso+'">'+faDigits(day)+'</button>';}
  html+='</div><div class="cal-foot"><button type="button" data-cal="today">امروز</button><button type="button" data-cal="clear">پاک کردن</button><button type="button" data-cal="close">بستن</button></div>';wrap.innerHTML=html;
 }
 function close(){let p=document.getElementById('jalali-pop');if(p)p.remove();openFor=null;}
 function show(input){close();openFor=input;const target=document.getElementById(input.dataset.dateFor);selected=target?.value||'';let j=toJalali(selected||new Date().toISOString());cy=j.y;cm=j.m;
  const p=document.createElement('div');p.id='jalali-pop';p.className='jalali-pop';document.body.appendChild(p);draw();
 }
 document.addEventListener('click',function(e){const input=e.target.closest('.jalali-input');if(input){show(input);return;}
 const picker=e.target.closest('#jalali-pop');if(picker){const btn=e.target.closest('button');if(!btn)return;
  if(btn.dataset.calDate!==undefined){const hidden=document.getElementById(openFor?.dataset.dateFor);if(hidden){hidden.value=btn.dataset.calDate;openFor.value=fmt(hidden.value);hidden.dispatchEvent(new Event('change',{bubbles:true}));}close();return;}
  switch(btn.dataset.cal){case'prev':cm--;if(cm<1){cm=12;cy--;}break;case'next':cm++;if(cm>12){cm=1;cy++;}break;case'today':{const iso=new Date().toISOString().slice(0,10),hidden=document.getElementById(openFor?.dataset.dateFor);if(hidden){hidden.value=iso;openFor.value=fmt(iso);hidden.dispatchEvent(new Event('change',{bubbles:true}));}close();return;}
  case'clear':{const hidden=document.getElementById(openFor?.dataset.dateFor);if(hidden){hidden.value='';openFor.value='';hidden.dispatchEvent(new Event('change',{bubbles:true}));}close();return;}case'close':close();return;}draw();return;
 }if(openFor)close();});
 document.addEventListener('keydown',e=>{if(e.key==='Escape')close();});
 window.Jalali={fmt,toJalali,fromJalali,monthLength,faDigits,latin,close};
})();
