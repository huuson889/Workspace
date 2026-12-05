// 0.2.20: TOTP QR drawn locally from Supabase's otpauth:// URI (same secret, never sent anywhere) with the
// Keepit logo in the centre. Error correction H (~30%) covers the ~5% of modules hidden behind the logo.
import qrcode from 'qrcode-generator';
import {brandSrc} from './brand.js';
export const TOTP_ISSUER='Keepit Admin';
export function totpMatrix(uri){
 if(typeof uri!=='string'||!/^otpauth:\/\/totp\/[^\s]+$/.test(uri)||uri.length>1000)throw Error('invalid_totp_uri');
 const q=qrcode(0,'H');q.addData(uri,'Byte');q.make();const n=q.getModuleCount();
 const logo=Math.max(7,Math.round(n*0.22)|1),from=(n-logo)/2,to=from+logo;
 const hidden=(r,c)=>r+1>from&&r<to&&c+1>from&&c<to;
 return {n,logo,from,dark:(r,c)=>q.isDark(r,c)&&!hidden(r,c),raw:(r,c)=>q.isDark(r,c),hidden};
}
export function totpQrSvg(uri){
 const m=totpMatrix(uri),quiet=4,size=m.n+quiet*2;let d='';
 for(let r=0;r<m.n;r++)for(let c=0;c<m.n;c++)if(m.dark(r,c))d+=`M${c+quiet} ${r+quiet}h1v1h-1z`;
 const pad=0.6,box=m.logo-pad*2,x=m.from+quiet;
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="QR thiết lập TOTP Keepit Admin"><rect width="${size}" height="${size}" style="fill:#fff;stroke:none"/><path d="${d}" style="fill:#000;stroke:none"/><rect x="${x}" y="${x}" width="${m.logo}" height="${m.logo}" rx="${(m.logo*0.22).toFixed(2)}" style="fill:#fff;stroke:none" shape-rendering="geometricPrecision"/><image href="${brandSrc}" x="${x+pad}" y="${x+pad}" width="${box}" height="${box}" preserveAspectRatio="xMidYMid meet"/></svg>`;
}
