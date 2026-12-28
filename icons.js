// Vonalas ikonok a plakát stílusában
const P={
ruha:['Menyasszonyi ruha','<path d="M9 3v3l-1.5 3L10 12l-6 9h16l-6-9 2.5-3L15 6V3"/><path d="M9 5c1 1.6 5 1.6 6 0M10 12h4"/>'],
oltony:['Öltöny','<path d="M8 3 4 6v15h16V6l-4-3"/><path d="m8 3 4 9 4-9M12 12v9M10 4l2 2 2-2-2-1zM15 15h2"/>'],
foto:['Fotó & videó','<path d="M4 7h3.5L9 4.5h6L16.5 7H20a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.6"/><path d="M18 10h.01"/>'],
zene:['Zene & party','<path d="M9 18V6l11-2.5V16"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/><path d="m9 9.5 11-2.5"/>'],
dekor:['Dekoráció','<circle cx="12" cy="10" r="2.2"/><path d="M12 7.8C9 5 10.5 2.5 12 2.5s3 2.5 0 5.3M14 9.3c1-4 4-3.5 4.5-2S17.6 11 14 10.7M13.3 11.9c3.8 1.5 2.8 4 1.3 4.5s-3.8-1-2.6-4.2M10.7 11.9c-3.8 1.5-2.8 4-1.3 4.5s3.8-1 2.6-4.2M10 9.3c-1-4-4-3.5-4.5-2S6.4 11 10 10.7M12 16.5V22"/>'],
etel:['Torta & finomság','<path d="M4 21h16v-6H4zM7 15v-5h10v5M12 10V6"/><path d="M12 3c1.3 1.5 1 3 0 3s-1.3-1.5 0-3M4 17.5c1.5 1.5 2.5 1.5 4 0s2.5-1.5 4 0 2.5 1.5 4 0 2.5-1.5 4 0"/>'],
koktel:['Koktél & ital','<path d="M4 5h16l-8 8.5zM12 13.5V21M8 21h8M7 8h10M15 5l2-3"/>'],
meghivo:['Meghívó','<path d="M3 6h18v13H3zM3 7l9 7 9-7"/><path d="M12 11.5c-3-2-1.5-4 0-2.5 1.5-1.5 3 .5 0 2.5"/>'],
ajandek:['Ajándék','<path d="M4 11h16v10H4zM3 7h18v4H3zM12 7v14M12 7C8 7 7 3 9.5 3S12 7 12 7s0-4 2.5-4S16 7 12 7"/>'],
szepseg:['Szépség','<path d="M12 3c.8 5.5 2.5 7.2 8 8-5.5.8-7.2 2.5-8 8-.8-5.5-2.5-7.2-8-8 5.5-.8 7.2-2.5 8-8zM19 16v5M16.5 18.5h5"/>'],
ekszer:['Ékszer','<circle cx="12" cy="15" r="6"/><path d="m9 3h6l2 2.5L12 9 7 5.5zM7 5.5h10"/>'],
rendezveny:['Rendezvény','<path d="M4 5h16v16H4zM4 10h16M8 3v4M16 3v4"/><path d="M12 18.5c-4-2.5-2-5 0-3.2 2-1.8 4 .7 0 3.2"/>'],
szemely:['Személy','<circle cx="12" cy="8" r="4"/><path d="M4.5 21c0-4.5 3-7 7.5-7s7.5 2.5 7.5 7"/>'],
egyeb:['Egyéb','<path d="M12 20.5C3 15 2.5 9 5.5 6.5 8 4.5 11 6 12 8.5c1-2.5 4-4 6.5-2 3 2.5 2.5 8.5-6.5 14z"/>']};
export const CATS=Object.fromEntries(Object.entries(P).map(([k,v])=>[k,v[0]]));
export const icon=(k,cls='')=>`<svg class="ic ${cls} ic-${P[k]?k:'egyeb'}" viewBox="0 0 24 24" aria-hidden="true">${(P[k]||P.egyeb)[1]}</svg>`;
