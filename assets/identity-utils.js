/* Minimal identifier validation for data ingestion only; no person lookup UI. */
(function(global){'use strict';
 const normalize=s=>String(s??'').replace(/[۰-۹]/g,c=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٠-٩]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/[\\s\\-]/g,'');
 const valid=s=>{const c=normalize(s);if(!/^\\d{10}$/.test(c)||/^(\\d)\\1{9}$/.test(c))return false;const sum=[...c.slice(0,9)].reduce((v,d,i)=>v+Number(d)*(10-i),0)%11;return Number(c[9])===(sum<2?sum:11-sum);};
 global.HavadesPersonSearch={normalize,valid};
})(window);
