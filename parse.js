// Román cégokmány / személyi szövegéből mezők kinyerése (a telefonon futó szövegfelismeréshez).
export function cnpOk(c){
  if(!/^[1-9]\d{12}$/.test(c))return false;
  const k='279146358279';let s=0;for(let i=0;i<12;i++)s+=c[i]*k[i];
  const r=s%11;return (r===10?1:r)===+c[12];
}
export function cuiOk(v){
  const c=String(v).replace(/^RO/i,'').replace(/\s/g,'');
  if(!/^\d{2,10}$/.test(c))return false;
  const b=c.slice(0,-1).padStart(9,'0'),k='753217532';let s=0;for(let i=0;i<9;i++)s+=b[i]*k[i];
  return (s*10%11)%10===+c.slice(-1);
}
export function ibanOk(v){
  const s=String(v).replace(/\s/g,'').toUpperCase();
  if(!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)||(s.startsWith('RO')&&s.length!==24))return false;
  let r=0;for(const ch of s.slice(4)+s.slice(0,4))for(const d of parseInt(ch,36).toString())r=(r*10+ +d)%97;
  return r===1;
}
const clean=s=>s.replace(/[|_~*«»"„”]/g,' ').replace(/\s+/g,' ').replace(/^[\s:;.,\-–/]+|[\s:;,\-–/]+$/g,'').trim();
const date=(d,m,y)=>`${d.padStart(2,'0')}.${m.padStart(2,'0')}.${y.length===2?'20'+y:y}`;

export function parseDoc(text,kind){
  const f={},t=text.replace(/\r/g,''),lines=t.split('\n').map(l=>l.trim()).filter(Boolean),flat=t.replace(/\s+/g,' ');
  const set=(k,v)=>{v=clean(v||'');if(v&&!f[k])f[k]=v};
  const after=(re,n=1)=>{const i=lines.findIndex(l=>re.test(l));if(i<0)return'';
    const same=clean(lines[i].replace(re,''));return same.length>3?same:lines.slice(i+1,i+1+n).join(' ')};

  if(kind!=='ceg'){
    // Gépi sor: IDROU... / SSNNNNNN<...
    const m=lines.map(l=>l.replace(/[\s«]/g,s=>s==='«'?'<<':'').toUpperCase());
    const a=m.map(l=>l.match(/[I1]DR[O0]U([A-Z<]{5,})/)).find(Boolean);
    if(a){const [sur,giv='']=a[1].split(/<<+/);if(sur&&giv)set('szemely_nev',(sur+' '+giv.replace(/<+[KCLX]*$/,'')).replace(/</g,' ').replace(/\s+/g,' '))}
    const b=m.map(l=>l.match(/^([A-Z]{2})([0-9O]{6})<[0-9O]?R[O0]U\d{6}\d[MF](\d{2})(\d{2})(\d{2})/)).find(Boolean);
    if(b){set('ci_serie',b[1]);set('ci_numar',b[2].replace(/O/g,'0'));set('ci_lejarat',date(b[5],b[4],b[3]))}
    const s=flat.match(/SERIA\s*([A-Z]{2})\s*N[RI][.:]?\s*(\d{6})/i);if(s){set('ci_serie',s[1].toUpperCase());set('ci_numar',s[2])}
    if(!f.szemely_nev){
      const sur=after(/^.*(Nume\/|Last name|\/Nom\b).*$/i),giv=after(/^.*(Prenume|First name).*$/i);
      if(/^[\p{Lu}\s-]{3,}$/u.test(clean(sur))&&/^[\p{Lu}\s-]{3,}$/u.test(clean(giv)))set('szemely_nev',sur+' '+giv);
    }
    const v=flat.match(/(\d{2})[.,](\d{2})[.,](\d{2,4})\s*[-–—]\s*(\d{2})[.,](\d{2})[.,](\d{4})/);
    if(v){set('ci_kiallitas',date(v[1],v[2],v[3]));f.ci_lejarat=date(v[4],v[5],v[6])}
    const spc=flat.match(/(SPCLEP|S\.P\.C\.L\.E\.P\.?|SPCJEP)\s+([\p{Lu}][\p{L}-]+(?:\s[\p{Lu}][\p{Ll}]+)?)/u);if(spc)set('ci_kiallito',spc[1]+' '+spc[2]);
    const i=lines.findIndex(l=>/domiciliu|adresse\/?|address/i.test(l));
    if(i>=0)set('lakcim',lines.slice(i+1,i+3).filter(l=>/jud|str|sat|com|mun|or[sș]|nr|bl/i.test(l)).join(', '));
  }
  for(const m of flat.matchAll(/(?<!\d)[1-8](?:[ ]?\d){12}(?!\d)/g)){const c=m[0].replace(/ /g,'');if(cnpOk(c)){set('cnp',c);break}}

  if(kind!=='szemelyi'){
    const c=flat.match(/(?:cod(?:ul)?\s+unic(?:\s+de)?\s+[iîÎI]nregistrare|C\.?U\.?I\.?|C\.?I\.?F\.?|cod(?:ul)?\s+de\s+[iî]nregistrare\s+fiscal[aă]|cod(?:ul)?\s+fiscal)[^0-9]{0,25}?((?:RO)?\s?\d{2,10})(?!\d)/i);
    if(c&&cuiOk(c[1].replace(/\s/g,'')))set('cui',c[1].replace(/\s/g,'').toUpperCase());
    const j=flat.match(/\b([JF]\s?\d{1,2}\s?\/\s?\d{1,6}\s?\/\s?(?:\d{2}[./]\d{2}[./])?\d{4}|[JF]\d{13})\b/);if(j)set('reg_com',j[1].replace(/\s/g,''));
    const co=t.match(/(?:firma|denumire[a]?|societatea|titular)[^\n:]{0,30}[:\s]+([^\n]*?(?:S\.?\s?R\.?\s?L\.?(?:-D)?|S\.?A\.?|P\.?F\.?A\.?|I\.?\s?I\.?|I\.?F\.?|PERSOAN[AĂ] FIZIC[AĂ] AUTORIZAT[AĂ]|[IÎ]NTREPRINDERE INDIVIDUAL[AĂ]))(?=[\s,;.]|$)/i)
      ||t.match(/^\s*([\p{Lu}\d][\p{Lu}\d &.,'-]{2,70}?\s(?:S\.?\s?R\.?\s?L\.?(?:-D)?|S\.A\.|P\.?F\.?A\.?|I\.I\.))\s*$/mu);
    if(co)set('ceg_nev',co[1]);
    const s=t.match(/(?:sediul?(?:\s+(?:social|profesional))?|adresa)[^\n:]{0,20}[:\s]\s*([^\n]{8,}(?:\n(?!\s*(?:cod|nr|data|activ|firma|num)[^\n]*)[^\n]{4,})?)/i);
    if(s)set('szekhely',s[1].replace(/\n/g,' '));
    const adm=t.match(/(?:[Aa]dministrator|ADMINISTRATOR|[Rr]eprezentant(?:\s+legal)?|[Tt]itular)[^\n:]{0,20}[:\s]\s*([\p{Lu}][\p{L}-]+(?:[ ][\p{Lu}][\p{L}-]+){1,3})/u);if(adm)set('szemely_nev',adm[1]);
    const ib=flat.match(/\bRO\d{2}\s?[A-Z]{4}(?:\s?[A-Z0-9]{4}){4}\b/);if(ib&&ibanOk(ib[0]))set('iban',ib[0].replace(/\s/g,''));
  }
  return f;
}
