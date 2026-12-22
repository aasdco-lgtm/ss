/* Service integration mapping engine. Pure JavaScript; no network or persistent credentials. */
(function(global){'use strict';
 const targets={police:'گزارش حادثه پلیس راهور',road:'گزارش بازدید راهداری',hospital:'پرونده پذیرش مرکز درمانی',redcrescent:'گزارش عملیات هلال‌احمر'};
 const fields=[
  ['externalId','شناسه گزارش دستگاه','string',true],['policeCode','کد کروکی پلیس','string',false],['province','استان','string',true],['road','محور جاده','string',false],['happenedAt','زمان وقوع','datetime',true],
  ['latitude','عرض جغرافیایی (Latitude)','number',false],['longitude','طول جغرافیایی (Longitude)','number',false],['severity','شدت حادثه','enum',true],['collisionType','نوع برخورد','enum',false],
  ['vehicleType','نوع وسیله نقلیه','string',false],['vehicleModel','مدل خودرو','string',false],['atFaultVehicle','خودروی مقصر','string',false],
  ['injured','تعداد مجروحان','integer',false],['severeInjured','مجروحان شدید','integer',false],['fatalities','تعداد متوفیان','integer',false],
  ['nationalId','کد ملی شخص مرتبط','string',false],['personCaseId','شماره پرونده بیمارستان','string',false],['personIdentifier','شناسه فرد','string',false],['personOutcome','وضعیت مصدوم','enum',false],
  ['personGender','جنسیت فرد','enum',false],['personAge','سن فرد','integer',false],['admissionHours','زمان پذیرش','enum',false],
  ['university','دانشگاه علوم پزشکی','string',false],['title','عنوان پیام/حادثه','string',false],['weather','وضعیت آب و هوا','string',false],['cause','علت حادثه','string',false],['lossAmount','خسارت ریالی','number',false],['notificationStatus','وضعیت پیام','string',false],['areaType','محدوده وقوع (urban/interurban)','string',false],['details','شرح گزارش','string',false]
 ];
 const fieldMap=Object.fromEntries(fields.map(([key,label,type,required])=>[key,{label,type,required}]));
 const mappings=fields.map(([target,,type,required])=>({source:target,target,transform:type==='integer'?'integer':type==='number'?'number':type==='datetime'?'datetime':type==='enum'?'enum':'string',defaultValue:'',valueMap:{},required:!!required}));
 const enums={severity:{'فوتی':'fatal','منجر به فوت':'fatal','جرحی':'injury','خسارتی':'damage'},collisionType:{'رخ به رخ':'headon','تصادف از عقب':'rear','از عقب':'rear','واژگونی':'rollover','جانبی':'side'},personOutcome:{'فوت':'deceased','متوفی':'deceased','مجروح':'injured','شدید':'severe'},personGender:{'مرد':'male','زن':'female'},admissionHours:{'زیر ۶ ساعت':'under6','بیش از ۶ ساعت':'over6','زیر 6 ساعت':'under6','بالای 6 ساعت':'over6'}};
 function cfg({id,name,agency,province='all',format='json',collectionPath='',enabled=true}){return {id,name,agency,target:agency,province,enabled,transport:'manual',method:'GET',url:'',format,collectionPath,timeoutSec:15,schema:[],mappings:JSON.parse(JSON.stringify(mappings)),createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};}
 function defaults(){return [
  cfg({id:'svc-police',name:'دریافت گزارش کروکی پلیس راهور',agency:'police'}),cfg({id:'svc-road',name:'دریافت گزارش سازمان راهداری',agency:'road'}),
  cfg({id:'svc-hospital',name:'دریافت پرونده پذیرش بیمارستان',agency:'hospital'}),cfg({id:'svc-redcrescent',name:'دریافت مأموریت هلال‌احمر',agency:'redcrescent'})
 ];}
 function readPath(obj,path){if(!path||path==='$')return obj;if(typeof path!=='string'||path.length>200||!/^[$\w\u0600-\u06FF][\w\u0600-\u06FF$]*(?:\.[\w\u0600-\u06FF$]+|\[\d+\])*$/.test(path))return undefined;
  let parts=path.replace(/\[(\d+)\]/g,'.$1').split('.');let cur=obj;for(const k of parts){if(['__proto__','constructor','prototype'].includes(k))return undefined;if(cur==null||!Object.hasOwn(cur,k))return undefined;cur=cur[k];}return cur;}
 function asRows(payload,config){let raw=typeof payload==='string'?parsePayload(payload,config.format):payload;let data=readPath(raw,config.collectionPath);if(data==null&&config.collectionPath)throw Error('مسیر آرایه/ریشه داده در پاسخ پیدا نشد: '+config.collectionPath);
  if(!config.collectionPath&&data&&typeof data==='object'&&!Array.isArray(data))data=Array.isArray(data.reports)?data.reports:Array.isArray(data.items)?data.items:data;
  if(data==null)throw Error('پاسخ ورودی خالی است');return Array.isArray(data)?data:[data];}
 function csv(text){let rows=[],cols=[],cell='',quoted=false,t=String(text).replace(/^\uFEFF/,'');for(let k=0;k<t.length;k++){let c=t[k];if(c==='"'){if(quoted&&t[k+1]==='"'){cell+='"';k++;}else quoted=!quoted;}else if(c===','&&!quoted){cols.push(cell);cell='';}else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&t[k+1]==='\n')k++;cols.push(cell);if(cols.some(x=>x.trim()))rows.push(cols);cols=[];cell='';}else cell+=c;}if(quoted)throw Error('فایل CSV دارای کوتیشن بسته‌نشده است');cols.push(cell);if(cols.some(x=>x.trim()))rows.push(cols);const head=rows.shift()?.map(x=>x.trim());if(!head?.length)throw Error('فایل CSV سربرگ ندارد');return rows.map(r=>Object.fromEntries(head.map((h,i)=>[h,r[i]??''])));}
 function parsePayload(raw,fmt='json'){if(typeof raw!=='string')return raw;try{return fmt==='csv'?csv(raw):JSON.parse(raw.replace(/^\uFEFF/,''));}catch(e){throw Error('خواندن '+fmt.toUpperCase()+' ناموفق بود: '+e.message);}}
 function inferSchema(row,prefix='',depth=0){if(!row||typeof row!=='object'||Array.isArray(row)||depth>4)return [];return Object.entries(row).flatMap(([key,v])=>{const p=prefix?prefix+'.'+key:key;if(v&&typeof v==='object'&&!Array.isArray(v))return inferSchema(v,p,depth+1);return [{path:p,type:v===null?'string':Array.isArray(v)?'array':typeof v==='number'?'number':typeof v==='boolean'?'boolean':'string',required:false}];});}
 function normalizeDigits(v){return String(v).replace(/[۰-۹]/g,c=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٠-٩]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)));}
 function parseDateTime(v){
  if(v==null||v==='')return '';
  const s=normalizeDigits(v).trim();
  const re=/^(?:(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})|(\d{1,2})[-\/](\d{1,2})[-\/](\d{4}))(?:[ T]+(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(AM|PM)?)?$/i;
  const m=s.match(re);
  if(m){
   let y,mo,d;
   if(m[1]){y=+m[1];mo=+m[2];d=+m[3];}
   else{mo=+m[4];d=+m[5];y=+m[6];}
   let hh=+(m[7]||0),mm=+(m[8]||0),ss=+(m[9]||0),ampm=(m[10]||'').toUpperCase();
   if(mm>59||ss>59)return '';
   if(ampm){if(hh<1||hh>12)return '';hh=(hh%12)+(ampm==='PM'?12:0);}else if(hh>23)return '';
   if(y>=1200&&y<=1600){
    if(!global.Jalali)return '';
    const iso=global.Jalali.fromJalali(y,mo,d);
    if(!iso||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(iso))return '';
    return iso+'T'+String(hh).padStart(2,'0')+':'+String(mm).padStart(2,'0')+':'+String(ss).padStart(2,'0');
   }
   const dt=new Date(Date.UTC(y,mo-1,d));
   if(dt.getUTCFullYear()!==y||dt.getUTCMonth()!==mo-1||dt.getUTCDate()!==d)return '';
   return String(y).padStart(4,'0')+'-'+String(mo).padStart(2,'0')+'-'+String(d).padStart(2,'0')+'T'+String(hh).padStart(2,'0')+':'+String(mm).padStart(2,'0')+':'+String(ss).padStart(2,'0');
  }
  // Accept only strict ISO values here; Date.parse() guesses many ambiguous
  // date formats and can silently reinterpret Jalali source text.
  if(/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?)?$/.test(s)&&!Number.isNaN(Date.parse(s)))return s;
  return '';
 }
 function transformValue(raw,m){if(raw===null||raw===undefined||raw==='')raw=m.defaultValue??'';if(raw===''||raw===null||raw===undefined)return '';
  let v=raw, key=String(v).trim();if(m.valueMap&&Object.hasOwn(m.valueMap,key))v=m.valueMap[key];else if(m.transform==='enum'&&enums[m.target]&&Object.hasOwn(enums[m.target],key))v=enums[m.target][key];
  switch(m.transform){case'number':{let n=Number(normalizeDigits(v).replace(/[,٬]/g,'').replace(/٫/g,'.'));if(!Number.isFinite(n))throw Error('عدد نامعتبر');return n;}case'integer':{let n=Number(normalizeDigits(v).replace(/[,٬]/g,'').replace(/٫/g,'.'));if(!Number.isFinite(n)||!Number.isInteger(n))throw Error('عدد صحیح نامعتبر');return n;}case'boolean':return v===true||['true','1','yes','بله'].includes(String(v).toLowerCase());case'datetime':return parseDateTime(v);case'trim':return String(v).trim();case'uppercase':return String(v).trim().toUpperCase();case'enum':return String(v).trim();default:return String(v);}}
 function checkSchema(row,schema){let errors=[];for(let d of schema||[]){let v=readPath(row,d.path);let absent=v===undefined||v===null||v==='';if(d.required&&absent)errors.push(`فیلد الزامی ${d.path} وجود ندارد`);if(!absent&&d.type==='number'&&(!Number.isFinite(Number(v))))errors.push(`نوع ${d.path} باید عددی باشد`);if(!absent&&d.type==='boolean'&&typeof v!=='boolean'&&!['true','false','0','1'].includes(String(v)))errors.push(`نوع ${d.path} باید منطقی باشد`);if(!absent&&d.type==='array'&&!Array.isArray(v))errors.push(`نوع ${d.path} باید آرایه باشد`);}return errors;}
 function mapRow(row,config){let errors=checkSchema(row,config.schema),out={agency:config.target||config.agency};let seen=new Set();for(let m of config.mappings||[]){if(!m.target||!m.source&&!m.defaultValue)continue;if(!fieldMap[m.target]){errors.push('مقصد ناشناخته: '+m.target);continue;}if(seen.has(m.target)){errors.push('مقصد تکراری: '+m.target);continue;}seen.add(m.target);try{let val=transformValue(readPath(row,m.source),m);if(m.required&&(val===''||val===null||val===undefined))errors.push('مقدار الزامی نگاشت نشده: '+fieldMap[m.target].label);if(val!==''&&val!==undefined&&val!==null)out[m.target]=val;}catch(err){errors.push(`${fieldMap[m.target].label}: ${err.message}`);}}
  if(config.province!=='all'&&out.province!==config.province)errors.push('استان گزارش خارج از دامنه سرویس است ('+config.province+')');return {data:out,errors};}
 function checkConfig(c){let errors=[];if(!String(c.name||'').trim())errors.push('عنوان سرویس الزامی است');if(!targets[c.target])errors.push('مقصد سرویس نامعتبر است');if(!['manual','file','http'].includes(c.transport))errors.push('نوع اتصال نامعتبر است');if(!['json','csv'].includes(c.format))errors.push('فرمت نامعتبر است');if(!Array.isArray(c.mappings)||!c.mappings.length)errors.push('حداقل یک نگاشت الزامی است');if((c.mappings||[]).filter(x=>x.target==='externalId').length!==1)errors.push('نگاشت شناسه گزارش دستگاه باید دقیقاً یک بار تعریف شود');if((c.mappings||[]).filter(x=>x.target==='province').length!==1)errors.push('نگاشت استان باید دقیقاً یک بار تعریف شود');if((c.mappings||[]).filter(x=>x.target==='happenedAt').length!==1)errors.push('نگاشت زمان وقوع باید دقیقاً یک بار تعریف شود');if(c.target==='police'&&!(c.mappings||[]).some(x=>x.target==='policeCode'))errors.push('کد کروکی برای پلیس باید نگاشت شود');if(c.target==='hospital'&&!(c.mappings||[]).some(x=>x.target==='personCaseId'))errors.push('شماره پرونده بیمارستان باید نگاشت شود');if(c.transport==='http'&&(!/^https:\/\//i.test(c.url||'')&&!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(?:\/|$)/i.test(c.url||'')))errors.push('نشانی HTTP باید HTTPS یا localhost باشد');if((c.mappings||[]).some(x=>x.source&&!x.source.match(/^[$\w\u0600-\u06FF][\w\u0600-\u06FF$]*(?:\.[\w\u0600-\u06FF$]+|\[\d+\])*$/)))errors.push('مسیر منبع نامعتبر است');if(new Set((c.mappings||[]).map(x=>x.target)).size!==(c.mappings||[]).length)errors.push('هر فیلد مقصد فقط یک نگاشت مجاز دارد');if((c.schema||[]).some(x=>!x.path||x.path.includes('__proto__')||x.path.includes('constructor')))errors.push('مسیر فیلد ورودی نامعتبر است');if(c.collectionPath&&readPath({data:{items:[]}},c.collectionPath)===undefined&&!/^[$\w\u0600-\u06FF][\w\u0600-\u06FF$]*(?:\.[\w\u0600-\u06FF$]+|\[\d+\])*$/.test(c.collectionPath))errors.push('مسیر مجموعه رکوردها نامعتبر است');return errors;}
 function batchPreview(payload,config){const rows=asRows(payload,config);if(rows.length>500)throw Error('هر نوبت حداکثر ۵۰۰ رکورد پذیرفته می‌شود');return rows.map((r,i)=>{let x=mapRow(r,config);return {row:i+1,source:r,data:x.data,errors:x.errors,status:x.errors.length?'invalid':'ready'};});}
 function sample(agency){const id='DEMO-'+String(Date.now()).slice(-8);const base={externalId:id,policeCode:agency==='police'?id:'POL-1405-10101',province:'آذربایجان شرقی',road:'تبریز - صوفیان',happenedAt:'1405/08/25 10:30',latitude:38.195,longitude:46.155,severity:'جرحی',collisionType:'رخ به رخ',injured:2,severeInjured:1,fatalities:0,details:'گزارش نمونه برای آزمون اتصال'};if(agency==='hospital'){base.personCaseId='HSP-'+id;base.personOutcome='مجروح';base.policeCode='POL-1405-10101';}return JSON.stringify({reports:[base]},null,2);}
 global.HavadesIntegrations={targets,fields,fieldMap,mappings,defaults,cfg,readPath,asRows,csv,parsePayload,inferSchema,parseDateTime,transformValue,checkSchema,mapRow,checkConfig,batchPreview,sample};
})(window);
