const pool = require('../../models/db.model');
const query = (sql, args=[]) => new Promise((resolve,reject)=>pool.query({sql,timeout:10000},args,(e,r)=>e?reject(e):resolve(r)));
let ready, failure=false;
function ensure(){
  return ready ||= query(`CREATE TABLE IF NOT EXISTS smartgrid_hmi_log (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, received_ms BIGINT NOT NULL,
    terminal_time VARCHAR(100), target_v DOUBLE,
    pltmh_vin DOUBLE, pltmh_vout DOUBLE, pltmh_ma DOUBLE,
    plts_vin DOUBLE, plts_vout DOUBLE, plts_ma DOUBLE,
    pltb_vin DOUBLE, pltb_vout DOUBLE, pltb_ma DOUBLE,
    INDEX by_time(received_ms,id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`).catch(e=>{ready=null;throw e});
}
const plants=['pltmh','plts','pltb'];
const fields=plants.flatMap(k=>['vin','vout','ma'].map(f=>k+'_'+f));
function start(service){
  ensure().catch(e=>console.error('Smartgrid table',e.code));
  let last=0;
  service.subscribe(({grid})=>{
    const s=grid.snapshot;
    if(!s || s.sequence<=last)return;
    last=s.sequence;
    const values=plants.flatMap(k=>{
      const p=s.sources.find(x=>x.key===k);
      return [p?.vin??null,p?.vout??null,Number.isFinite(p?.iout)?Math.round(p.iout*1000):null];
    });
    ensure().then(()=>query('INSERT INTO smartgrid_hmi_log (received_ms,terminal_time,target_v,'+fields.join(',')+') VALUES (?)',
      [[s.receivedAt,s.terminalTime?.slice(0,100)??null,s.targetVoltage,...values]]))
      .then(()=>{failure=false}).catch(e=>{if(!failure)console.error('Smartgrid log',e.code);failure=true});
  });
}
async function page(req,res){
  const all=req.query.all==='1' && req.query.export==='1';
  const {before}=req.query;
  const date=all?'1970-01-01':req.query.date;
  const from=Date.parse(date+'T00:00:00+07:00');
  if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(from)||new Date(from+25200000).toISOString().slice(0,10)!==date||
     (before!==undefined&&(!/^\d+$/.test(before)||!Number.isSafeInteger(+before))))return res.status(400).json({message:'Tanggal atau posisi log tidak valid.'});
  const size=req.query.export==='1'?500:15;
  try{
    await ensure();
    const args=all?[0,Number.MAX_SAFE_INTEGER]:[from,from+86400000];
    if(before)args.push(+before);
    const rows=await query('SELECT * FROM smartgrid_hmi_log WHERE received_ms>=? AND received_ms<? '+(before?'AND id<? ':'')+'ORDER BY id DESC LIMIT ?', [...args,size+1]);
    const more=rows.length>size;
    if(more)rows.pop();
    res.json({rows,next:more?rows.at(-1).id:null,failure});
  }catch{res.status(503).json({message:'Riwayat Smartgrid belum dapat dibaca. Periksa MySQL.'});}
}
module.exports={start,page};
