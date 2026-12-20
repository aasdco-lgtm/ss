/* Real lon/lat positions on OSM raster basemap; points/grid work offline. No dependencies. */
(function(){'use strict';
 const maxLat=85.05112878;
 const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
 function world(lat,lng,z){let size=256*2**z,phi=clamp(lat,-maxLat,maxLat)*Math.PI/180;return {x:(lng+180)/360*size,y:(1-Math.log(Math.tan(phi)+1/Math.cos(phi))/Math.PI)/2*size};}
 function unworld(x,y,z){let size=256*2**z,n=Math.PI-2*Math.PI*y/size;return {lat:(180/Math.PI)*Math.atan(Math.sinh(n)),lng:x/size*360-180};}
 function mount(el,points=[],opts={}){
  if(!el)return; let state={zoom:opts.zoom||5,center:opts.center||{lat:32.1,lng:53.7},points,opts,drag:null,online:true};
  // Reuse visible tile elements while panning to avoid repeated network requests.
  const cachedTiles=new Map();
  el.classList.add('geo-map');el.innerHTML='<div class="map-grid"><span>نقشه جغرافیایی | شبکه مختصات WGS84</span></div><svg class="map-outline" aria-hidden="true"></svg><div class="map-tiles"></div><div class="map-pins"></div><div class="map-controls"><button type="button" data-mzoom="+" title="بزرگنمایی">+</button><button type="button" data-mzoom="-" title="کوچکنمایی">−</button><button type="button" data-mzoom="home" title="نمای سراسری">⌂</button><button type="button" data-mbasemap title="نمایش نقشه آفلاین" aria-label="تغییر حالت نقشه آنلاین و آفلاین" aria-pressed="false">◉</button></div><div class="map-credit">© OpenStreetMap contributors · Natural Earth · EPSG:3857</div>';
  const tiles=el.querySelector('.map-tiles'),pins=el.querySelector('.map-pins'),outline=el.querySelector('.map-outline');
  function draw(){let w=el.clientWidth||750,h=el.clientHeight||420,z=state.zoom,c=world(state.center.lat,state.center.lng,z);
   pins.innerHTML='';const left=c.x-w/2,top=c.y-h/2;
   tiles.style.display=state.online?'':'none';
   if(!state.online){cachedTiles.forEach(im=>im.remove());cachedTiles.clear();el.classList.remove('map-online');}
   // Offline geographic reference: Natural Earth country borders and key city labels.
   const geo=window.HavadesGeo;if(geo){outline.setAttribute('viewBox',`0 0 ${w} ${h}`);
    let shapes='';const pos=(lat,lng)=>{let p=world(lat,lng,z);return {x:p.x-left,y:p.y-top};};
    geo.countries.forEach(country=>{country.rings.forEach(ring=>{let d=ring.map(([lng,lat],i)=>{let q=pos(lat,lng);return (i?'L':'M')+q.x.toFixed(1)+','+q.y.toFixed(1);}).join(' ')+' Z';
      shapes+=`<path d="${d}" fill="${country.iran?'#a4d5ce':'#d6e1dc'}" fill-opacity="${country.iran?'.8':'.5'}" stroke="${country.iran?'#468c81':'#adbfb8'}" stroke-width="1.2"/>`;});
      let q=pos(country.center[0],country.center[1]);if(q.x>0&&q.x<w&&q.y>0&&q.y<h)shapes+=`<text x="${q.x}" y="${q.y}" text-anchor="middle" fill="${country.iran?'#396d66':'#91a2a1'}" font-size="${country.iran?15:11}" font-family="Tahoma,sans-serif">${country.name}</text>`;});
    if(z>=5)geo.cities.forEach(([name,lat,lng])=>{let q=pos(lat,lng);if(q.x>0&&q.x<w&&q.y>0&&q.y<h)shapes+=`<circle cx="${q.x}" cy="${q.y}" r="2.5" fill="#477a7b"/><text x="${q.x+5}" y="${q.y+4}" font-family="Tahoma,sans-serif" font-size="9" fill="#558485">${name}</text>`;});
    outline.innerHTML=shapes;
   }
   if(state.online){
    const x0=Math.floor(left/256),x1=Math.ceil((left+w)/256),y0=Math.floor(top/256),y1=Math.ceil((top+h)/256),limit=2**z,visible=new Set();
    for(let tx=x0;tx<=x1;tx++)for(let ty=y0;ty<=y1;ty++){
     if(tx<0||ty<0||tx>=limit||ty>=limit)continue;
     const key=`${z}/${tx}/${ty}`;visible.add(key);
     let im=cachedTiles.get(key);
     if(!im){
      im=document.createElement('img');im.className='map-tile';im.loading='lazy';
      // OpenStreetMap requires web clients to send Referer; no-referrer causes blocked tiles.
      im.referrerPolicy='strict-origin-when-cross-origin';
      im.src=`https://tile.openstreetmap.org/${key}.png`;
      im.onload=()=>el.classList.add('map-online');
      im.onerror=()=>{cachedTiles.delete(key);im.remove();};
      cachedTiles.set(key,im);tiles.appendChild(im);
     }
     im.style.left=(tx*256-left)+'px';im.style.top=(ty*256-top)+'px';
    }
    cachedTiles.forEach((im,key)=>{if(!visible.has(key)){im.remove();cachedTiles.delete(key);}});
   }
   state.points.forEach((p,i)=>{if(!Number.isFinite(+p.lat)||!Number.isFinite(+p.lng)||p.lat==null||p.lng==null)return;const a=world(+p.lat,+p.lng,z),x=a.x-left,y=a.y-top;if(x<-25||x>w+25||y<-30||y>h+30)return;
    let b=document.createElement('button');b.type='button';b.className='map-pin '+(p.risk?'danger':'')+(p.kind==='hotspot'?' hotspot':'')+(Number.isInteger(p.band)?' band-'+p.band:'');b.style.left=x+'px';b.style.top=y+'px';b.title=p.title||'حادثه';b.innerHTML=p.kind==='hotspot'?'◎':(p.risk?'!':'●');b.dataset.pointIndex=i; b.onclick=e=>{e.stopPropagation();if(opts.onSelect)opts.onSelect(p);else if(opts.onPick)opts.onPick({lat:p.lat,lng:p.lng});else showInfo(p,x,y);};pins.appendChild(b);
   });
  }
  function showInfo(p,x,y){pins.querySelectorAll('.map-tooltip').forEach(x=>x.remove());const s=document.createElement('div');s.className='map-tooltip';s.style.left=clamp(x,115,Math.max(125,el.clientWidth-115))+'px';s.style.top=clamp(y-15,60,el.clientHeight-20)+'px';s.textContent=p.title||p.name||'حادثه';pins.appendChild(s);}
  const basemapBtn=el.querySelector('[data-mbasemap]');
  basemapBtn.addEventListener('click',e=>{e.stopPropagation();state.online=!state.online;
   basemapBtn.setAttribute('aria-pressed',String(!state.online));
   basemapBtn.title=state.online?'نمایش نقشه آفلاین':'نمایش نقشه آنلاین';
   basemapBtn.textContent=state.online?'◉':'▧';draw();
  });
  el.querySelectorAll('[data-mzoom]').forEach(b=>b.addEventListener('click',e=>{e.stopPropagation();let v=b.dataset.mzoom;if(v==='home'){state.center={lat:32.1,lng:53.7};state.zoom=5;}else state.zoom=clamp(state.zoom+(v==='+'?1:-1),3,14);draw();}));
  el.addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;state.drag={x:e.clientX,y:e.clientY,center:{...state.center},moved:false};el.setPointerCapture(e.pointerId);});
  el.addEventListener('pointermove',e=>{if(!state.drag)return;let dx=e.clientX-state.drag.x,dy=e.clientY-state.drag.y;if(Math.abs(dx)+Math.abs(dy)>5)state.drag.moved=true;const p=world(state.drag.center.lat,state.drag.center.lng,state.zoom);state.center=unworld(p.x-dx,p.y-dy,state.zoom);draw();});
  el.addEventListener('pointerup',e=>{if(!state.drag)return;const dragging=state.drag;state.drag=null;if(!dragging.moved&&opts.onPick&&!e.target.closest('button')){const rect=el.getBoundingClientRect(),c=world(state.center.lat,state.center.lng,state.zoom);let target=unworld(c.x+e.clientX-rect.left-rect.width/2,c.y+e.clientY-rect.top-rect.height/2,state.zoom);opts.onPick({lat:+target.lat.toFixed(6),lng:+target.lng.toFixed(6)});} });
  el.addEventListener('wheel',e=>{e.preventDefault();state.zoom=clamp(state.zoom+(e.deltaY<0?1:-1),3,14);draw();},{passive:false});
  const resize=new ResizeObserver(()=>draw());resize.observe(el);draw();
  return {setPoints(v){state.points=v;draw();},setCenter(v,z){state.center=v;if(z)state.zoom=z;draw();},destroy(){resize.disconnect();}};
 }
 window.HavadesMap={mount,world,unworld};
})();
