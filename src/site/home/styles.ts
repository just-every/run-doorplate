export const styles = `
main{max-width:1180px;margin:auto;padding:0 24px}
h1,h2{letter-spacing:-.02em;line-height:1.06;font-weight:730}
.hero{display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,1fr);gap:56px;align-items:center;padding:56px 0 72px}
h1{font-size:clamp(40px,5.4vw,66px)}
.hero p{color:var(--gray);font-size:clamp(18px,1.6vw,21px);margin-top:22px;max-width:34em}
.go{display:flex;gap:24px;align-items:center;flex-wrap:wrap;margin-top:30px}
.hero .fine{font-size:16px;margin-top:22px}
.sheet{background:white;border:1px solid var(--line);border-radius:14px;padding:22px 24px;box-shadow:var(--shadow)}
.hero .sheet p{font-size:16px;margin-top:8px}
.top{display:flex;justify-content:space-between;gap:12px;align-items:start}
.tag{font-size:14px;font-weight:600;background:#fde4e1;color:#8c1d13;border-radius:20px;padding:1px 11px;white-space:nowrap}
.swap{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:16px;font-size:20px;font-weight:600}
.swap div{border-radius:9px;padding:11px 14px}.swap small{display:block;font-size:14px;font-weight:450}
.is{background:#fdeeec}.be{background:#e4f5ea}
.hero .proof{font-size:15px}
.note{margin:-6px 0 0 34px;position:relative;border-left:5px solid #f0b13c}
.hero .note p:first-child{color:#1f2342;font-size:18px;margin-top:0}
figcaption{margin-top:14px;font-size:14px;color:var(--gray)}
.jobs{background:white;border:1px solid var(--line);border-radius:16px;padding:8px 36px}
.jobs>div{display:grid;grid-template-columns:150px minmax(0,1fr);gap:24px;padding:30px 0;border-top:1px solid var(--line)}
.jobs>div:first-child{border-top:0}
h3{font-size:17px;font-weight:600;color:var(--ink);padding-top:5px}
.jobs h2{font-size:28px}.jobs p,.agent p{color:var(--gray);margin-top:9px;max-width:44em}
.agent{padding:64px 0 0}.agent h2{font-size:clamp(28px,3vw,38px)}
@media(max-width:860px){.hero{grid-template-columns:minmax(0,1fr);gap:38px;padding:30px 0 48px}.jobs{padding:4px 22px}.jobs>div{grid-template-columns:minmax(0,1fr);gap:2px;padding:24px 0}}
@media(max-width:480px){main{padding:0 16px}.note{margin-left:14px}.swap{font-size:17px}.sheet{padding:18px}}
`
