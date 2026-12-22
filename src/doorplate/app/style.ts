import branding from '../../branding.json' with { type: 'json' }

export const style = `
@font-face{font-family:Outfit;src:url('/fonts/outfit/outfit-latin-wght-normal.woff2') format('woff2');font-weight:100 900;font-display:swap}
*{box-sizing:border-box}
:root{--ink:${branding.primaryColor};--text:#1f2342;--soft:#565b7c;--line:#dcdfed;--edge:#8187a8;--wash:#eceefa;--star:#e09a12;font:15px/1.5 system-ui,sans-serif;color:var(--text);background:#f4f5fb}
body,h1,h2,h3,p,dl,dd,ul,ol,form,fieldset,blockquote,pre{margin:0;padding:0}
ul,ol{list-style:none}
[hidden]{display:none!important}
a{color:var(--ink);text-underline-offset:3px}
main{width:min(1180px,calc(100% - 40px));margin:0 auto;padding:30px 0 80px;overflow-wrap:anywhere}
main:focus{outline:none}
h1,h2,.logo{font-family:Outfit,system-ui,sans-serif;letter-spacing:-.01em;line-height:1.15}
h1{font-size:clamp(28px,3.4vw,38px);font-weight:720}
h2{font-size:21px;font-weight:680}
h3{font-size:16px;font-weight:650}
h2+p{margin-top:6px}
small,.soft{font-size:14px;color:var(--soft)}
.skip{position:absolute;left:12px;top:-60px;background:white;padding:12px;z-index:9}.skip:focus{top:8px}
.top{background:white;border-bottom:1px solid var(--line)}
.top>div{width:min(1180px,calc(100% - 40px));margin:0 auto;display:flex;align-items:center;gap:26px;min-height:66px;flex-wrap:wrap}
.logo{display:flex;align-items:center;gap:10px;font-size:21px;font-weight:720;text-decoration:none;color:var(--text);min-width:0}
.logo img{flex:none}
.tabs{display:flex;gap:2px;margin-left:auto}
.tabs a{padding:9px 13px;border-radius:8px;text-decoration:none;font-weight:560;color:var(--soft);white-space:nowrap}
.tabs a:hover{background:var(--wash);color:var(--ink)}
.tabs [aria-current]{color:var(--ink);background:var(--wash)}
.badge{display:inline-block;min-width:20px;padding:1px 6px;margin-left:6px;border-radius:10px;background:var(--ink);color:white;font-size:12px;font-weight:650;text-align:center}
.head{display:flex;justify-content:space-between;align-items:end;gap:16px;flex-wrap:wrap;margin-bottom:24px}
.head p{margin-top:6px;color:var(--soft);max-width:64ch}
.card{background:white;border:1px solid var(--line);border-radius:12px;padding:20px 22px}
.stack{display:grid;grid-template-columns:minmax(0,1fr);gap:18px;align-content:start}
.two{display:grid;grid-template-columns:minmax(0,3fr) minmax(0,2fr);gap:18px;align-items:start}
.tiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;margin-bottom:18px}
.tile{display:block;text-decoration:none;color:inherit;background:white;border:1px solid var(--line);border-radius:12px;padding:16px 18px}
.tile:hover{border-color:var(--ink)}
.tile b{display:block;font:720 27px/1.2 Outfit,system-ui;color:var(--text);margin:2px 0}
.spread{display:flex;justify-content:space-between;gap:12px;align-items:baseline;flex-wrap:wrap}
.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.list>li{padding:15px 0;border-top:1px solid var(--line)}
.list>li:first-child{border-top:0;padding-top:12px}
.list>li:last-child{padding-bottom:2px}
.step{display:grid;grid-template-columns:28px minmax(0,1fr);gap:12px}
.step>span{width:26px;height:26px;border-radius:50%;background:var(--wash);color:var(--ink);font-weight:700;font-size:13px;display:grid;place-items:center}
.step a{font-weight:620}
.pill{display:inline-block;padding:2px 10px;border-radius:20px;font-size:13px;font-weight:600;background:var(--wash);color:var(--ink);white-space:nowrap}
.pill.warn{background:#fdeed2;color:#714400}
.pill.bad{background:#fde4e1;color:#8c1d13}
.pill.good{background:#dff3e6;color:#125b35}
.pill.quiet{background:#eeeff4;color:#51556f}
.stars{color:transparent;background:linear-gradient(90deg,var(--star) var(--part),#d3d6e6 var(--part));-webkit-background-clip:text;background-clip:text;letter-spacing:1px;white-space:nowrap}.stars+span{margin-right:6px}
table{width:100%;border-collapse:collapse;overflow-wrap:normal}
.scroll{overflow-x:auto}.scroll th:first-child{min-width:118px}
th,td{text-align:left;vertical-align:top;padding:11px 14px 11px 0;border-top:1px solid var(--line)}
thead th{border-top:0;font-size:13px;color:var(--soft);font-weight:600;padding-top:0}
td.num,th.num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.unknown{color:#6b7092;font-style:italic}
.up{color:#125b35}.down{color:#8c1d13}
.change{display:grid;grid-template-columns:minmax(0,1fr) 22px minmax(0,1fr);gap:8px;align-items:center;margin:10px 0}
.change>div{padding:9px 12px;border-radius:8px;background:#f6f7fc;min-height:42px}
.change .now{background:#fdeeec}.change .right{background:#e4f5ea}
.change small{display:block;font-size:12px}
blockquote{border-left:3px solid var(--line);padding-left:14px;margin:8px 0;white-space:pre-wrap}
pre{white-space:pre-wrap;font:14px/1.55 system-ui;background:#f6f7fc;border-radius:8px;padding:14px;max-height:420px;overflow:auto}
label{display:grid;grid-template-columns:minmax(0,1fr);gap:5px;font-weight:580;font-size:14px}
label small{font-weight:400}
.check{display:flex;gap:9px;align-items:start;font-weight:480}.check input{width:18px;height:18px;min-height:0;margin:2px 0 0;flex:none}
input,select,textarea{font:400 16px/1.4 system-ui;color:var(--text);width:100%;min-height:42px;padding:8px 11px;border:1px solid var(--edge);border-radius:8px;background:white}
textarea{min-height:88px;resize:vertical}
fieldset{border:0;display:grid;gap:12px}legend{font-weight:580;font-size:14px;padding:0 0 6px}
.form{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;margin-top:14px}
.pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
.days{display:grid;grid-template-columns:repeat(auto-fit,minmax(132px,1fr));gap:10px}
button,.button{display:inline-flex;align-items:center;justify-content:center;min-height:42px;padding:9px 17px;border-radius:8px;border:1px solid var(--ink);background:var(--ink);color:white;font:600 15px/1.2 system-ui;text-decoration:none;cursor:pointer;justify-self:start}
button:hover,.button:hover{filter:brightness(1.18)}
.plain{background:white;color:var(--ink);border-color:var(--edge)}.plain:hover{background:var(--wash);filter:none}
.danger{background:white;color:#8c1d13;border-color:#c98079}
:focus-visible{outline:3px solid #6f78d8;outline-offset:2px}
details>summary{cursor:pointer;font-weight:620;color:var(--ink);padding:4px 0;min-height:32px}
.note{background:#e4f5ea;border-radius:10px;padding:13px 16px;margin-bottom:18px}
.note.stop{background:#fde4e1}
.empty{padding:14px 0;color:var(--soft)}
.facts{display:grid;grid-template-columns:130px minmax(0,1fr)}
.facts dt,.facts dd{padding:10px 0;border-top:1px solid var(--line)}
.facts dt{padding-right:14px;color:var(--soft);font-weight:560;font-size:14px}
.facts dt:first-of-type,.facts dt:first-of-type+dd{border-top:0}
.facts small{display:block}
@media(max-width:900px){.two{grid-template-columns:minmax(0,1fr)}.tiles{grid-template-columns:repeat(2,minmax(0,1fr))}.tabs{margin:0 -20px;padding:0 20px 10px;width:calc(100% + 40px);overflow-x:auto}.top>div{gap:8px;padding-top:10px}}
@media(max-width:560px){main,.top>div{width:calc(100% - 32px)}.tabs{margin:0 -16px;padding:0 16px 10px;width:calc(100% + 32px)}main{padding-top:22px}.card{padding:16px}.pair{grid-template-columns:minmax(0,1fr)}.tile{padding:13px 14px}.tile b{font-size:23px}.facts{grid-template-columns:96px minmax(0,1fr)}
 .change{grid-template-columns:minmax(0,1fr)}.change>span{display:none}}
`
