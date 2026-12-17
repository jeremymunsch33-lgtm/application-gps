/* Lecture directe du fichier privé avec le compte Google de l'utilisateur.
   Le jeton et les données ne sont conservés que dans la mémoire de l'onglet. */
(function () {
  'use strict';
  const config = window.GPS_CONFIG || {};
  const fields = ['saison','periode','semaine','groupe','jour','moment','partie','athletique','player','temps','tpi','gs','acc','dec','distance','r15','r19','r19n','sprint','sprintN','d30','d32','vitesse','vmaxPct','matchType','matchGroup','journee','poste','positionStatus','statut','sourceRow'];
  const columns = {saison:'Saison',periode:'Periode',semaine:'Semaine',groupe:'Groupe',jour:'Date',moment:'Moment',partie:'PARTIE',athletique:'ATHLETIQUE',player:'Player',temps:'min',tpi:'TPI',gs:'GS',acc:'A3 (n)',dec:'D3 (n)',distance:'Distance (m)',r15:'R>15 (m)',r19:'R>19,8 (m)',r19n:'R>19,8 (n)',sprint:'Sprint (m)',sprintN:'Sprint (n)',d30:'Sprint 30m (m)',d32:'Sprint 32m (m)',vitesse:'Max Speed (km/h)',vmaxPct:'Max Speed (%)'};
  const numeric = new Set(['temps','tpi','gs','acc','dec','distance','r15','r19','r19n','sprint','sprintN','d30','d32','vitesse','vmaxPct']);
  let token = '', expires = 0, cached = null, bannerRevision = '';
  const str = v => String(v == null ? '' : v).trim();
  const norm = v => str(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,'');
  const group = v => ({u19:'espoir',u17:'avenir',u16:'avenir',rp:'elite'}[norm(v)] || norm(v));
  function num(v) { if (v == null || v === '') return null; const n=Number(str(v).replace(/[\s\u00a0\u202f]/g,'').replace(',','.').replace(/%$/,'')); return Number.isFinite(n)?n:null; }
  function date(v) { if(typeof v==='number') return new Date(Date.UTC(1899,11,30)+Math.round(v)*86400000).toISOString().slice(0,10); const s=str(v), m=/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s); return m?m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0'):s; }
  function minutes(v) { if(typeof v==='number')return v*1440; const m=/^(\d+):(\d{1,2}):(\d{1,2}(?:\.\d+)?)$/.exec(str(v));return m&&+m[2]<60&&+m[3]<60?+m[1]*60+(+m[2])+(+m[3])/60:null; }
  function table(values, required, label) { if(!values || !values.length)throw Error('Feuille vide : '+label); const head=values[0].map(norm), indices={}; required.forEach(k=>{indices[k]=head.indexOf(norm(k));if(indices[k]<0)throw Error('Colonne introuvable dans '+label+' : '+k)});return values.slice(1).map(row=>{let o={};required.forEach(k=>o[k]=row[indices[k]]);return o}); }
  function key() { let v=Array.from(arguments).map(x=>str(x).toLocaleLowerCase('fr'));return v.every(Boolean)?JSON.stringify(v):null; }
  function convert(tables, formats) {
    const e=table(tables[0],Object.values(columns).concat(['Time']),'EFFECTIF');
    const matches=table(tables[1],['Saison','Semaine','ATHLETIQUE','Groupe','Date','Type','Journée'],'MATCH');
    const positions=table(tables[2],['Saison','Player','Groupe','Journée','Poste','Statut'],'POSTE MATCH');
    const players=table(tables[3],['Player',"Groupe d'entrainement",'POSTE','Photo URL'],'JOUEURS').map(p=>({player:str(p.Player),groupe:str(p["Groupe d'entrainement"]),poste:str(p.POSTE),photo:str(p['Photo URL'])})).filter(p=>p.player);
    const opponents=tables[4]&&tables[4].length?table(tables[4],['Saison','Championnat','Journée','Equipe DOM','URL 1','Equipe EXT','URL 2','Score','Lieu'],'ADVERSAIRE'):[];
    const l1=tables[5]&&tables[5].length?table(tables[5],['Poste','Distance (m)','Volume (m/min)','R>15 (m)','% R>15 (m)','R>19,8 (m)','%R>19,8 (m)','Distance Sprint (m)','m/min sprint','Acc','Decc'],'RÉFÉRENCE L1'):[];
    const logos=tables[6]&&tables[6].length?table(tables[6],['Equipe','Logo URL'],'LOGOS'):[];
    const byTeam=new Map();logos.forEach(item=>{const k=norm(item.Equipe);if(!k)return;if(!byTeam.has(k))byTeam.set(k,[]);byTeam.get(k).push(str(item['Logo URL']))});
    opponents.forEach(item=>{['DOM','EXT'].forEach((side,i)=>{const entries=byTeam.get(norm(item['Equipe '+side]));item['logo'+side]=entries?(entries.length===1?entries[0]:''):str(item['URL '+(i+1)]);if(entries&&entries.length>1)item.logoWarning=true})});
    const m=new Map(), p=new Map(), mExact=new Map(),pExact=new Map();function add(map,k,v){if(!k)return;if(!map.has(k))map.set(k,[]);map.get(k).push(v)}
    matches.forEach(x=>{add(m,key(x.Saison,x.Semaine,x.ATHLETIQUE,group(x.Groupe),date(x.Date)),x);add(mExact,key(x.Saison,x.Semaine,x.ATHLETIQUE,norm(x.Groupe),date(x.Date)),x)});
    positions.forEach(x=>{add(p,key(x.Saison,x.Player,group(x.Groupe),x.Journée),x);add(pExact,key(x.Saison,x.Player,norm(x.Groupe),x.Journée),x)});
    function resolve(exactMap,aliasMap,exactKey,aliasKey,rawGroup){const direct=exactMap.get(exactKey)||[];if(direct.length)return direct;const normalized=norm(rawGroup),category=group(rawGroup);return (aliasMap.get(aliasKey)||[]).filter(candidate=>normalized===category||norm(candidate.Groupe)===group(candidate.Groupe))} 
    const rows=e.map((raw,i)=>{let r={sourceRow:i+2};Object.keys(columns).forEach(k=>r[k]=numeric.has(k)?num(raw[columns[k]]):str(raw[columns[k]]));r.jour=date(raw.Date);if(r.temps===null)r.temps=minutes(raw.Time);if(r.vmaxPct!==null && formats[i] && /%/.test(str(formats[i][0])))r.vmaxPct*=100;r.matchType='';r.matchGroup='';r.journee='';r.poste='';r.positionStatus='';r.statut='';
      if(/match/i.test(r.athletique)){const mm=resolve(mExact,m,key(r.saison,r.semaine,r.athletique,norm(r.groupe),r.jour),key(r.saison,r.semaine,r.athletique,group(r.groupe),r.jour),r.groupe);if(mm.length!==1||!str(mm[0].Journée))r.positionStatus=mm.length>1?'match_ambigu':'match_absent';else{r.matchType=str(mm[0].Type);r.matchGroup=str(mm[0].Groupe);r.journee=str(mm[0].Journée);const pp=resolve(pExact,p,key(r.saison,r.player,norm(r.groupe),r.journee),key(r.saison,r.player,group(r.groupe),r.journee),r.groupe);if(pp.length!==1||!str(pp[0].Poste))r.positionStatus=pp.length>1?'poste_ambigu':'poste_absent';else{r.poste=str(pp[0].Poste);r.statut=str(pp[0].Statut);r.positionStatus='ok'}}}return r}).filter(r=>r.player&&r.jour);
    return {rows,players,opponents,l1,matches:matches.map(x=>({saison:str(x.Saison),semaine:str(x.Semaine),athletique:str(x.ATHLETIQUE),groupe:str(x.Groupe),jour:date(x.Date),type:str(x.Type),journee:str(x.Journée)}))};
  }
  async function getRange(range, option) {
    const url='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(config.spreadsheetId)+'/values/'+encodeURIComponent(range)+'?valueRenderOption='+option+'&dateTimeRenderOption=SERIAL_NUMBER';
    const response=await fetch(url,{headers:{Authorization:'Bearer '+token},cache:'no-store'});
    if(response.status===401){token='';cached=null;clearBanner();showLogin('Votre connexion a expiré. Reconnectez-vous.');throw Error('Connexion expirée')}
    if(response.status===403){token='';cached=null;clearBanner();showLogin('Accès refusé : vérifiez le partage du fichier et l’activation de l’API Google Sheets.');throw Error('Accès refusé')}
    if(!response.ok){const err=Error('Lecture Google Sheets impossible ('+response.status+'). Vérifiez les noms des feuilles et la configuration.');err.status=response.status;throw err}
    return (await response.json()).values||[];
  }
  const logoCache = new Map();
  function clearLogos(){logoCache.forEach(entry=>{if(entry.url)URL.revokeObjectURL(entry.url)});logoCache.clear()}
  function driveFileId(link){try{const u=new URL(String(link||''));if(u.hostname!=='drive.google.com')return '';const m=/^\/file\/d\/([A-Za-z0-9_-]+)/.exec(u.pathname);const id=m?m[1]:u.searchParams.get('id');return id&&/^[A-Za-z0-9_-]+$/.test(id)?id:''}catch(e){return ''}}
  window.gpsDriveLogoId=driveFileId;
  window.gpsLoadDriveLogo=async function(link){const id=driveFileId(link);if(!id||!token||Date.now()>=expires)throw Error('Connexion Google requise');if(logoCache.has(id))return logoCache.get(id).promise;const currentToken=token,entry={url:''};entry.promise=(async()=>{const r=await fetch('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(id)+'?alt=media',{headers:{Authorization:'Bearer '+currentToken},cache:'no-store'});if(!r.ok){let detail='';try{const info=await r.json();detail=(info.error&&info.error.message)||''}catch(ignore){}const err=Error(r.status===401?'La connexion Google a expiré. Déconnectez-vous puis reconnectez-vous.':r.status===403?'Google Drive refuse la lecture : vérifiez que l’autorisation Drive a été acceptée et que l’API Google Drive est activée dans le projet.':r.status===404?'Fichier introuvable pour ce compte : vérifiez le lien et le compte Google utilisé.':'Chargement Drive impossible (code '+r.status+').');err.status=r.status;err.googleDetail=detail;throw err}const blob=await r.blob();if(!/^image\/(png|jpeg|gif|webp)$/i.test(blob.type))throw Error('Format de logo non pris en charge');if(token!==currentToken)throw Error('Connexion expirée');entry.url=URL.createObjectURL(blob);return entry.url})().catch(err=>{logoCache.delete(id);throw err});logoCache.set(id,entry);return entry.promise};
  function clearBanner(){bannerRevision='';const banner=document.querySelector('.report-banner');if(banner)banner.style.backgroundImage='none'}
  async function loadPrivateBanner(metadata, optional) {
    const header=metadata[0]||[], marker=str(header[0]), revision=str(header[1]), count=Number(header[2]);
    if(!marker){clearBanner();return}
    if(marker!=='BANDEAU_PNG_BASE64'||!/^([a-f0-9]{64})$/.test(revision)||!Number.isInteger(count)||count<1||count>100){clearBanner();return}
    if(revision===bannerRevision)return;
    const sessionToken=token, ranges=[];
    for(let start=2;start<count+2;start+=20)ranges.push("'BANDEAU'!A"+start+':A'+Math.min(start+19,count+1));
    const values=await Promise.all(ranges.map(optional));
    const parts=values.flat().map(row=>str(row[0]));
    if(parts.length!==count||parts.some(part=>!/^P:[A-Za-z0-9+/=]+$/.test(part))){clearBanner();return}
    const encoded=parts.map(part=>part.slice(2)).join('');if(!encoded.startsWith('iVBORw0KGgo')){clearBanner();return}
    const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
    const digest=await crypto.subtle.digest('SHA-256',bytes);
    const actual=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
    if(actual!==revision||token!==sessionToken){clearBanner();return}
    const banner=document.querySelector('.report-banner');if(banner)banner.style.backgroundImage='url("data:image/png;base64,'+encoded+'")';bannerRevision=revision;
  }
  async function bootstrap(force, requested) {
    if(!token || Date.now()>=expires)throw Error('Connectez-vous avec Google.');
    if(force||!cached){const optional=range=>getRange(range,'UNFORMATTED_VALUE').catch(err=>{if(err.status===400)return [];throw err});const result=await Promise.all([getRange("'EFFECTIF'!A:AC",'UNFORMATTED_VALUE'),getRange("'MATCH'!A:G",'UNFORMATTED_VALUE'),getRange("'POSTE MATCH'!A:J",'UNFORMATTED_VALUE'),getRange("'JOUEURS'!A:D",'UNFORMATTED_VALUE'),getRange("'EFFECTIF'!X2:X",'FORMATTED_VALUE'),optional("'ADVERSAIRE'!A:I"),optional("'RÉFÉRENCE L1'!A:K"),optional("'LOGOS'!A:B"),optional("'BANDEAU'!A1:C1")]); cached=convert([...result.slice(0,4),result[5],result[6],result[7]],result[4]);try{await loadPrivateBanner(result[8],optional)}catch(error){clearBanner();if(!token)throw error}document.getElementById('sync-status').textContent='Données chargées à '+new Date().toLocaleTimeString('fr-FR');}
    const seasons=Array.from(new Set(cached.rows.map(r=>r.saison).filter(Boolean))).sort((a,b)=>a.localeCompare(b,'fr',{numeric:true}));
    const ordered=cached.rows.filter(r=>r.saison&&r.groupe&&r.moment&&r.athletique).sort((a,b)=>b.jour.localeCompare(a.jour));
    const season=seasons.includes(requested)?requested:(ordered.length?ordered[0].saison:seasons[seasons.length-1]||'');
    return {format:'json',content:{season,seasons,fields,rows:cached.rows.filter(r=>r.saison===season).map(r=>fields.map(k=>r[k]??null)),players:cached.players,opponents:cached.opponents,l1:cached.l1,matches:cached.matches,allRows:cached.rows.map(r=>fields.map(k=>r[k]??null)),referenceError:''}};
  }
  function showLogin(message){document.getElementById('auth-panel').style.display='flex';document.getElementById('auth-status').textContent=message||'';}
  window.google=window.google||{};window.google.script={run:{withSuccessHandler(fn){this.success=fn;return this},withFailureHandler(fn){this.failure=fn;return this},getDashboardBootstrap(force,season){let ok=this.success,fail=this.failure;bootstrap(force,season).then(ok).catch(fail)}}};
  window.addEventListener('DOMContentLoaded',()=>{
    document.getElementById('login').addEventListener('click',()=>{
      if(!config.clientId||config.clientId.startsWith('REMPLACER')||!config.spreadsheetId||config.spreadsheetId.startsWith('REMPLACER')){showLogin('Configurez d’abord config.js en suivant le guide.');return}
      if(!window.google.accounts){showLogin('Le service de connexion Google n’est pas chargé. Vérifiez votre connexion Internet.');return}
      const client=google.accounts.oauth2.initTokenClient({client_id:config.clientId,scope:'https://www.googleapis.com/auth/spreadsheets.readonly https://www.googleapis.com/auth/drive.readonly',callback:async response=>{if(response.error){showLogin('Connexion refusée : '+response.error);return}token=response.access_token;expires=Date.now()+(response.expires_in||3600)*1000-30000;cached=null;try{await bootstrap(true,'');document.getElementById('auth-panel').style.display='none';document.getElementById('refresh').click()}catch(e){token='';cached=null;showLogin(e.message)}}});client.requestAccessToken();
    });
    document.getElementById('logout').addEventListener('click',()=>{let old=token;token='';expires=0;cached=null;clearBanner();clearLogos();if(old&&google.accounts)google.accounts.oauth2.revoke(old,()=>{});location.reload()});
    setInterval(()=>{if(token && document.visibilityState==='visible')document.getElementById('refresh').click()},300000);
  });
  if(typeof module!=='undefined'&&module.exports)module.exports={convert,minutes,date};
})();
